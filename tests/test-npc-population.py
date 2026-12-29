"""Population policy against small winning-record tables, without game files."""
import collections
import copy
import importlib.util
import json
import pathlib
import struct
import sys
import tempfile
import types
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[1]
DEV = ROOT / "scripts" / "dev"
sys.path.insert(0, str(DEV))


def load_module(name, filename):
    path = DEV / filename
    if not path.is_file():
        raise AssertionError("Required population implementation is missing: " + filename)
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


CAST = load_module("population_test_cast", "Build-CastTable.py")


def desc(number):
    return "%x:Skyrim.esm" % number


class SanctumPopulationTests(unittest.TestCase):
    def test_sanctum_reserves_one_regular_draugr_inside_existing_tier_cap(self):
        population = load_module("sanctum_test_population", "Build-NpcPopulation.py")
        def enemy(ref, cell, name, keep=True):
            return {"ref": desc(ref), "cell": desc(cell), "name": name, "keep": keep,
                    "habitat": "dungeon", "role": "enemy", "location": desc(0x18ee9), "tier": 1}

        rows = [
            enemy(0x1d219, 0x371de, "Draugr"),
            enemy(0x29600, 0x9b0e, "Bandit"), enemy(0x29602, 0x9b0e, "Bandit"),
            enemy(0x29613, 0x9b0d, "Bandit"),
            # More wights than Skyrim puts there, so tier 1's cap of 14 cuts.
            *[enemy(ref, 0x371de, "Draugr Wight") for ref in [0x380b3, 0x380b5, 0x380b7, 0x380b8] + list(range(0x380b9, 0x380c1))],
            enemy(0x38e5d, 0x371dd, "Draugr", keep=False),
            enemy(0x38e5f, 0x371dd, "Draugr"),
            enemy(0x9b0f9, 0x371dd, "Restless Draugr"),
            enemy(0x9bcd6, 0x371dd, "Dragon Priest"),
        ]
        reordered = list(reversed(copy.deepcopy(rows)))
        for fixtures in (rows, reordered):
            population.assign_caps(fixtures)
            kept = [row for row in fixtures if row["keep"]]
            self.assertEqual(len(kept), 14)
            # The reserved draugr stands in the Sanctum; the rooms share the
            # rest by size (#8628), so the Sanctum keeps one more beside it.
            self.assertIn(desc(0x38e5f), [row["ref"] for row in kept if row["cell"] == desc(0x371dd)])
            self.assertEqual({row["cell"] for row in kept}, {desc(n) for n in (0x9b0d, 0x9b0e, 0x371de, 0x371dd)})
            self.assertEqual({row["cap"] for row in kept}, {14})


class KilkreathPopulationTests(unittest.TestCase):
    def setUp(self):
        self.population = load_module("kilkreath_test_population", "Build-NpcPopulation.py")

    def rows(self):
        # Kilkreath as the Dec 10 catalogue has it: Temple, Ruins and
        # Catacombs, the Forsworn camp, and the hares and fox outside.
        def enemy(ref, cell, world=None):
            return {"ref": desc(ref), "cell": desc(cell), "world": world and desc(world), "keep": True,
                    "habitat": "dungeon", "role": "enemy", "location": desc(0x19260), "tier": 3,
                    "pos": [0.0, 0.0, 0.0]}

        def wild(ref, cell, species):
            return dict(enemy(ref, cell, 0x3c), role="animal", species=species, pos=[-61000.0, 98000.0, 0.0])

        temple, ruins, catacombs, camp = 0x15255, 0x4624f, 0x27d1c, 0x356a3
        rows = [enemy(ref, temple) for ref in (0x9cba0, 0x9cba2, 0x9cba5, 0x9cba8, 0x9cbab, 0x9cbad, 0x9cbb0)]
        rows += [enemy(ref, ruins) for ref in (0x9cbb3, 0x9cbb8, 0x9cbbb, 0x9cbbd, 0x9cbc0, 0x9cbc3, 0x9cbc8)]
        rows += [enemy(ref, catacombs) for ref in (0x29d87, 0x9cbc9, 0x9cbd1, 0x9cbd2, 0x9cbd3)]
        rows += [enemy(ref, camp, 0x35699) for ref in (0x93a34, 0x93a35, 0x93a3a)]
        rows += [wild(ref, 0x92a2, "rabbit") for ref in (0x1071a5, 0x1071a6, 0x1071a7)]
        rows += [wild(0x1071a4, 0x92c4, "fox")]
        return rows

    def test_tier_3_keeps_all_twenty_two(self):
        # The designer's tables: at most 35 enemies at tier 3, so all of
        # Kilkreath's 22 stand.
        for rows in (self.rows(), list(reversed(self.rows()))):
            self.population.assign_caps(rows)
            kept = [row for row in rows if row["keep"] and row["role"] == "enemy"]
            self.assertEqual(len(kept), 22)
            self.assertEqual({row["cap"] for row in kept}, {35})

    def test_every_room_shares_the_tier_cap(self):
        # The same rooms at tier 1, whose cap of 14 cuts.
        def tier_one():
            rows = self.rows()
            for row in rows:
                row["tier"] = 1
            return rows
        for rows in (tier_one(), list(reversed(tier_one()))):
            self.population.assign_caps(rows)
            kept = collections.Counter(row["cell"] for row in rows if row["keep"] and row["role"] == "enemy")
            self.assertEqual(sum(kept.values()), 14)
            # One each, then the other ten by size: 6, 6, 4 and 2 more
            # inhabitants share them as 3.3, 3.3, 2.2 and 1.1, so 3, 3, 2 and
            # 1, and the one left over to the first of the two largest parts.
            self.assertEqual(kept[desc(0x15255)], 5)
            self.assertEqual(kept[desc(0x4624f)], 4)
            self.assertEqual(kept[desc(0x27d1c)], 3)
            self.assertEqual(kept[desc(0x356a3)], 2)
            refs = {row["ref"] for row in rows if row["keep"]}
            self.assertLessEqual({desc(ref) for ref in (0x9cbc0, 0x9cbc9, 0x29d87)}, refs)

    def test_with_the_temple_joined_every_room_keeps_its_share_of_tier_1(self):
        # #8635: the Temple is one of Kilkreath's rooms in the tier table, so
        # as the build gives each room its table tier, the Temple, the Ruins
        # and the Catacombs share tier 1's 14 (1 or 2 a chamber), each room
        # keeps at least one, and the Forsworn camp outdoors is no room of it.
        rooms, _ = self.population.dungeon_tier_rooms()
        for rows in (self.rows(), list(reversed(self.rows()))):
            for row in rows:
                if not row["world"] and row["cell"].lower() in rooms:
                    row["tier"] = row["dungeonTier"] = rooms[row["cell"].lower()]
                    row["dungeonPlace"] = "Kilkreath Ruins"
            self.population.assign_caps(rows)
            kept = collections.Counter(row["cell"] for row in rows if row["keep"] and row["role"] == "enemy")
            self.assertEqual({row["dungeonTier"] for row in rows if "dungeonTier" in row}, {1})
            # One each, then the other eleven by size: 6, 6 and 4 more share
            # them as 4.1, 4.1 and 2.75, so 4, 4 and 2, and the last to the
            # Catacombs' larger remainder.
            self.assertEqual((kept[desc(0x15255)], kept[desc(0x4624f)], kept[desc(0x27d1c)]), (5, 5, 4))
            self.assertEqual(kept[desc(0x356a3)], 3)
            refs = {row["ref"] for row in rows if row["keep"]}
            self.assertLessEqual({desc(ref) for ref in (0x9cbc0, 0x9cbc9)}, refs)

    def test_wildlife_outside_takes_no_dungeon_slot(self):
        rows = self.rows()
        self.population.assign_caps(rows)
        for row in rows:
            if row["role"] == "animal":
                self.assertTrue(row["keep"])
                self.assertNotIn("encounter", row["populationBucket"])

    def test_skyrims_rabbit_race_is_a_rabbit(self):
        self.assertEqual(self.population.species_of("HareRace"), "rabbit")


class RedbellyPopulationTests(unittest.TestCase):
    def test_every_one_the_game_placed_stays_at_tier_one(self):
        population = load_module("redbelly_test_population", "Build-NpcPopulation.py")
        mine = desc(0x1382e)
        refs = range(0xd53ff, 0xd5405)
        rows = [
            {"ref": desc(ref), "cell": mine, "location": mine, "keep": True,
             "habitat": "dungeon", "role": "animal", "species": "spider", "tier": 1}
            for ref in refs
        ]
        unrelated = dict(rows[0], cell=desc(0x123), location=desc(0x123))
        population.assign_caps([*rows, unrelated])
        kept = [row for row in rows if row["keep"]]
        # Three were cut while tier 1 held spiders (#8588). It holds skeevers
        # now, and three of them was too few (#10368).
        self.assertEqual({row["ref"] for row in kept}, {desc(n) for n in refs})
        self.assertEqual({row["tier"] for row in kept}, {1})
        self.assertTrue(unrelated["keep"])


class PublishedQuestPopulationTests(unittest.TestCase):
    def test_two_published_targets_in_one_room_share_the_dungeon_cap(self):
        population = load_module("quest_test_population", "Build-NpcPopulation.py")
        location = "1914d:Skyrim.esm"
        target_room = "152b1:Skyrim.esm"
        targets = {"267b1:Skyrim.esm", "267b2:Skyrim.esm"}
        self.assertLessEqual(targets, population.published_target_kinds().keys())
        room_refs = [(target_room, ref) for ref in sorted(targets)]
        room_refs += [(desc(i), desc(0x40000 + i)) for i in range(1, 20)]
        rows = [{"ref": ref, "cell": cell, "location": location, "keep": True,
                 "habitat": "cave", "role": "enemy", "species": "skeleton", "tier": 1}
                for cell, ref in room_refs]
        reordered = list(reversed(copy.deepcopy(rows)))
        for fixture in (rows, reordered):
            population.assign_caps(fixture, targets)
            kept = [row for row in fixture if row["keep"]]
            self.assertLessEqual(targets, {row["ref"] for row in kept})
            self.assertEqual(len(kept), 14)
            self.assertEqual(len({row["cell"] for row in kept}), 13)
        self.assertEqual({row["ref"] for row in rows if row["keep"]},
                         {row["ref"] for row in reordered if row["keep"]})


class Catalogue:
    def __init__(self):
        self.tables = {tag: {} for tag in CAST.WANTED}
        self.tables.update({b"ACHR": {}, b"REFR": {}})
        self.keywords = {}
        for index, name in enumerate([
            "ActorTypeNPC", "LocTypeHold", "LocTypeCity", "LocTypeTown",
            "LocTypeFarm", "LocTypeBanditCamp", "LocTypeGiantCamp",
            "LocTypeDungeon", "LocTypeCave", "LocTypeSewer", "LocTypeWilderness",
            "LocTypeDraugrCrypt", "LocTypeMilitaryFort", "LocTypeWarlockLair"
        ], 1):
            key = desc(index)
            self.keywords[name] = key
            self.tables[b"KYWD"][key] = {"edid": name}
        self.races = {}
        for index, name in enumerate([
            "NordRace", "WolfRace", "BearBrownRace", "GiantRace", "ChickenRace", "CowRace"
        ], 0x200):
            key = desc(index)
            self.races[name] = key
            self.tables[b"RACE"][key] = {"edid": name, "keywords":
                [self.keywords["ActorTypeNPC"]] if name == "NordRace" else []}
        self.factions = {}
        for index, (name, flags, sells) in enumerate([
            ("GuardFactionWhiterun", 0, None),
            ("ServicesWhiterunGeneralGoods", CAST.VENDOR, desc(0x900)),
            ("JobMerchantFaction", 0, None),
            ("WhiterunBanneredMareFaction", CAST.VENDOR, None),
            ("BanditFaction", 0, None), ("GiantFaction", 0, None),
        ], 0x400):
            key = desc(index)
            self.factions[name] = key
            self.tables[b"FACT"][key] = {"edid": name, "flags": flags, "sells": sells}
        self.world = desc(0x500)
        self.city_world = desc(0x501)
        self.tables[b"WRLD"][self.world] = {"edid": "Tamriel"}
        self.tables[b"WRLD"][self.city_world] = {"edid": "WhiterunWorld"}
        self.locations = {}
        self.cells = {}
        self.location("hold", "WhiterunHoldLocation", "LocTypeHold", None)
        self.location("city", "WhiterunLocation", "LocTypeCity", "hold")
        self.location("town", "RiverwoodLocation", "LocTypeTown", "hold")
        self.location("farm", "BattleBornFarmLocation", "LocTypeFarm", "hold")
        self.location("bandit", "HaltedStreamCampLocation", "LocTypeBanditCamp", "hold")
        self.location("giant", "SecundasKissLocation", "LocTypeGiantCamp", "hold")
        self.location("dungeon", "WhiterunCatacombsLocation", "LocTypeDungeon", "city")
        self.location("sewer", "WhiterunSewersLocation", "LocTypeSewer", "city")
        self.location("cave", "GreywinterWatchLocation", "LocTypeCave", "hold")
        self.location("wild", "WhiterunForestLocation", "LocTypeWilderness", "hold")
        self.bases = {}
        self.base("guard", "WhiterunGuard", "NordRace", ["GuardFactionWhiterun"])
        self.base("court", "BalgruufCourtMember", "NordRace")
        self.base("vendor", "WhiterunGuildTrader", "NordRace", ["ServicesWhiterunGeneralGoods"])
        self.base("bandit", "BanditMelee", "NordRace", ["BanditFaction"])
        self.base("giant", "EncGiant", "GiantRace", ["GiantFaction"])
        self.base("wolf", "EncWolf", "WolfRace")
        self.base("bear", "EncBrownBear", "BearBrownRace")
        self.base("chicken", "Chicken", "ChickenRace")
        self.base("cow", "Cow", "CowRace")

    def location(self, key, edid, keyword, parent):
        number = 0x600 + len(self.locations)
        identity = desc(number)
        self.locations[key] = identity
        self.tables[b"LCTN"][identity] = {"edid": edid, "name": edid,
            "keywords": [self.keywords[keyword]],
            "parent": self.locations.get(parent)}
        cell = desc(number + 0x100)
        self.cells[key] = cell
        self.tables[b"CELL"][cell] = {"edid": edid + "Cell", "location": identity,
            "interior": key in ("dungeon", "sewer", "cave"), "persistent": False,
            "world": self.city_world if key == "city" else self.world,
            "grid": (number, 0)}

    def base(self, key, edid, race, factions=(), rank=0):
        identity = desc(0x800 + len(self.bases))
        self.bases[key] = identity
        self.tables[b"NPC_"][identity] = {"edid": edid, "name": edid,
            "race": self.races[race], "factions": [(self.factions[f], rank) for f in factions],
            "uses": 0, "acbs": 0}
        return identity

    def placement(self, base, location, index=0x1000):
        identity = desc(index)
        cell = self.tables[b"CELL"][self.cells[location]]
        row = {"base": self.bases[base], "cell": self.cells[location],
            "world": cell["world"], "location": self.locations[location],
            "pos": (10.0, 10.0), "disabled": False, "deleted": False}
        self.tables[b"ACHR"][identity] = row
        return identity, row


class PopulationTests(unittest.TestCase):
    def test_transport_classification_sees_unlisted_active_factions(self):
        for edid, known, custom in [
            ('DLC2RRGjalundSaltSageWindhelm', None, 'CustomFerryFaction'),
            ('DLC2RRGjalundSaltSageWindhelm', None, 'CustomCarriageFaction'),
            ('KmodCarriageDriverWinterhold', 'JobCarriageFaction', 'CustomFerryFaction'),
            ('KmodFerrymanDragonBridge', 'DLC1FerrySystemFaction', 'CustomCarriageFaction'),
        ]:
            with self.subTest(edid=edid, custom=custom):
                self.setUp()
                factions = [name for name in [known, custom] if name]
                for index, name in enumerate(factions):
                    identity = desc(0xf000 + index)
                    self.catalogue.factions[name] = identity
                    self.catalogue.tables[b'FACT'][identity] = {'edid': name, 'flags': 0}
                self.catalogue.bases['transport'] = self.catalogue.base('transport', edid, 'NordRace', factions)
                ref, actor = self.catalogue.placement('transport', 'town')
                with self.assertRaisesRegex(ValueError, 'ambiguous'):
                    self.population.classify(CAST.Cast(self.catalogue.tables), ref, actor)

    def test_transport_classification_ignores_inactive_conflicting_factions(self):
        identity = desc(0xf000)
        self.catalogue.factions['CustomFerryFaction'] = identity
        self.catalogue.tables[b'FACT'][identity] = {'edid': 'CustomFerryFaction', 'flags': 0}
        base = self.catalogue.base('captain', 'DLC2RRGjalundSaltSageWindhelm',
                                   'NordRace', ['CustomFerryFaction'], rank=-1)
        self.catalogue.bases['captain'] = base
        ref, actor = self.catalogue.placement('captain', 'town')
        result = self.population.classify(CAST.Cast(self.catalogue.tables), ref, actor)
        self.assertTrue(result['keep'])
        self.assertEqual(result['displayName'], 'Ship Captain')

    def test_descriptive_transport_titles_use_source_role(self):
        self.assertEqual(self.population.transport_title('KmodCarriageDriverWinterhold', ['KmodFastTravelDialogueFaction']), 'Coach Driver')
        self.assertEqual(self.population.transport_title('KmodFerrymanDragonBridge', ['KmodFerryRoute1Faction']), 'Ferry Operator')
        self.assertEqual(self.population.transport_title('DLC2RRGjalundSaltSageWindhelm', []), 'Ship Captain')
        for faction in ['DLC1FerrySystemFaction', 'JobCarriageFaction']:
            with self.assertRaises(ValueError):
                self.population.transport_title('DLC2RRGjalundSaltSageWindhelm', [faction])
        with self.assertRaises(ValueError):
            self.population.transport_title('UnclassifiedService', ['KmodFastTravelDialogueFaction'])

    def test_authored_corpses_do_not_consume_live_encounter_capacity(self):
        ref, actor = self.catalogue.placement('bandit', 'dungeon')
        actor['startsDead'] = True
        result = self.population.classify(CAST.Cast(self.catalogue.tables), ref, actor)
        self.assertFalse(result['keep'])

    def test_named_creatures_without_unique_flag_are_cut(self):
        for name, family in [('Meeko', 'wolf'), ('Lord Tusk', 'bear'),
                             ('Old Salty', 'wolf'), ('Krosis', 'bandit')]:
            with self.subTest(name=name):
                self.setUp()
                self.catalogue.tables[b'NPC_'][self.catalogue.bases[family]]['name'] = name
                self.classify(family, 'wild', False)

    @classmethod
    def setUpClass(cls):
        cls.population = load_module("population_test_builder", "Build-NpcPopulation.py")
        if not callable(getattr(cls.population, "classify", None)):
            raise AssertionError("Population builder must expose classify(Cast, ref, actor)")

    def setUp(self):
        self.catalogue = Catalogue()

    def classify(self, base, location, keep, index=0x1000):
        ref, actor = self.catalogue.placement(base, location, index)
        result = self.population.classify(CAST.Cast(self.catalogue.tables), ref, actor)
        self.assertIsInstance(result, dict)
        for key in ("role", "reason", "habitat", "keep"):
            self.assertIn(key, result)
        self.assertTrue(result["role"])
        self.assertTrue(result["reason"])
        self.assertTrue(result["habitat"])
        self.assertIs(result["keep"], keep, (base, location, result))
        return result

    def test_dungeon_cells_lists_every_dungeon_cave_and_sewer_interior(self):
        # #8614, Patrick, 10 Dec 2026: no claimable storage in any part of
        # any dungeon. A room with no tier and nobody in it is still listed.
        cat = self.catalogue

        def interior(number, edid, location):
            cell = desc(number)
            cat.tables[b"CELL"][cell] = {"edid": edid, "location": cat.locations[location],
                "interior": True, "persistent": False, "world": cat.world, "grid": (number, 0)}
            return cell

        empty_room = interior(0x7f0, "WhiterunCatacombs02", "dungeon")
        house = interior(0x7f1, "BreezehomeCell", "city")
        farmhouse = interior(0x7f2, "BattleBornFarmhouse", "farm")
        interior(0x7f3, "WerewolfPreload", "dungeon")
        cells = set(self.population.dungeon_cells(CAST.Cast(cat.tables)))
        self.assertEqual(cells, {cat.cells["dungeon"], cat.cells["sewer"], cat.cells["cave"], empty_room})
        self.assertNotIn(house, cells)
        self.assertNotIn(farmhouse, cells)

    def test_a_race_that_swims_and_cannot_walk_is_marked_to_keep_to_water(self):
        # RACE DATA flags: 0x40 swims, 0x100 walks (#2067).
        fish = desc(0x2f0)
        self.catalogue.tables[b"RACE"][fish] = {"edid": "SlaughterfishRace", "keywords": [], "raceFlags": 0x40}
        self.catalogue.races["SlaughterfishRace"] = fish
        self.catalogue.base("fish", "EncSlaughterfish", "SlaughterfishRace")
        self.assertTrue(self.classify("fish", "wild", True)["swims"])
        self.catalogue.tables[b"RACE"][self.catalogue.races["WolfRace"]]["raceFlags"] = 0x40 | 0x100
        self.assertFalse(self.classify("wolf", "wild", True, 0x1001)["swims"], "A wolf that can swim still walks")

    def test_ambush_bases_are_marked(self):
        base = self.catalogue.base("ambush", "LvlDraugrAmbushMelee1HMale", "NordRace", ["BanditFaction"])
        self.catalogue.tables[b"NPC_"][base]["name"] = "Draugr"
        self.assertTrue(self.classify("ambush", "dungeon", True)["ambush"])
        self.assertFalse(self.classify("bandit", "dungeon", True, 0x1001)["ambush"])

    def test_test_worlds_and_test_interiors_are_cut_but_real_cells_named_test_are_not(self):
        cells = self.catalogue.tables[b"CELL"]
        # A worldspace the game keeps for testing (CWTestHold).
        self.catalogue.tables[b"WRLD"][self.catalogue.world]["edid"] = "CWTestHold"
        result = self.classify("wolf", "wild", False)
        self.assertEqual(result["reason"], "Test or holding cell, never in the world as placed")
        self.catalogue.tables[b"WRLD"][self.catalogue.world]["edid"] = "Tamriel"
        # Tamriel has real exterior cells named Test... (TestReach): kept.
        cells[self.catalogue.cells["wild"]]["edid"] = "TestReach"
        self.classify("wolf", "wild", True, 0x1001)
        # An interior that holds actors until a script moves them: cut.
        cells[self.catalogue.cells["cave"]]["edid"] = "WerewolfPreload"
        result = self.classify("wolf", "cave", False, 0x1002)
        self.assertEqual(result["reason"], "Test or holding cell, never in the world as placed")
        # A bank called Holdings is not a holding cell.
        cells[self.catalogue.cells["cave"]]["edid"] = "RiftenRethanHoldingsBank"
        self.assertNotEqual(self.classify("bandit", "cave", True, 0x1003)["reason"],
                            "Test or holding cell, never in the world as placed")

    def test_the_soul_cairn_and_its_boneyard_hold_no_npc(self):
        # Patrick, 28 Nov 2026 (#7474, #7475): no NPC in the Soul Cairn.
        for edid in ("DLC01SoulCairn", "DLC01Boneyard"):
            with self.subTest(world=edid):
                self.setUp()
                self.catalogue.tables[b"WRLD"][self.catalogue.world]["edid"] = edid
                result = self.classify("wolf", "wild", False)
                self.assertEqual(result["reason"], "The Soul Cairn is where the dead go; no NPC lives there")
        self.setUp()
        self.classify("wolf", "wild", True)

    def door(self, index, location, far, **extra):
        """A load door standing in a location's cell, leading to door far (#7474)."""
        cell = self.catalogue.cells[location]
        row = {"cell": cell, "world": None if self.catalogue.tables[b"CELL"][cell]["interior"]
               else self.catalogue.tables[b"CELL"][cell]["world"], "deleted": False,
               "teleport": desc(far) if far else None}
        row.update(extra)
        self.catalogue.tables[b"REFR"][desc(index)] = row

    def door_pair(self, index, outside, inside, **extra):
        self.door(index, outside, index + 1, **extra)
        self.door(index + 1, inside, index)

    def kept_rows(self, placements):
        rows = []
        for index, (base, location) in enumerate(placements):
            ref, actor = self.catalogue.placement(base, location, 0x3000 + index)
            # The reader gives an actor in an interior no world, as here.
            if self.catalogue.tables[b"CELL"][actor["cell"]]["interior"]:
                actor["world"] = None
            result = self.population.classify(CAST.Cast(self.catalogue.tables), ref, actor)
            self.assertTrue(result["keep"], (base, location, result))
            rows.append({**actor, **result, "ref": ref})
        return rows

    def test_a_place_no_usable_door_reaches_holds_no_npc(self):
        # Tamriel's wilds, a dungeon its door leads into, a sewer behind the
        # dungeon's own door, and a cave that has a door of its own that no
        # door outside leads to.
        self.door_pair(0x7000, "wild", "dungeon")
        self.door_pair(0x7010, "dungeon", "sewer")
        self.door(0x7020, "cave", 0x7000)
        rows = self.kept_rows([("wolf", "wild"), ("bandit", "dungeon"),
                               ("bandit", "sewer"), ("bandit", "cave")])
        self.population.cut_unreachable(CAST.Cast(self.catalogue.tables), rows)
        kept = {row["cell"]: row["keep"] for row in rows}
        cells = self.catalogue.cells
        self.assertEqual(kept, {cells["wild"]: True, cells["dungeon"]: True,
                                cells["sewer"]: True, cells["cave"]: False})
        cut = [row for row in rows if not row["keep"]]
        self.assertEqual([row["reason"] for row in cut], ["No door people can use leads here"])

    def test_a_tier_copy_is_reached_by_the_door_its_tier_is_picked_at(self):
        # #8100: no door leads into a copy; the door panel at the place's own
        # way in puts people there. Every enemy of every copy was cut (23 Dec).
        cat = self.catalogue
        copies = {"dungeon": desc(0x7f8), "cave": desc(0x7f9)}
        for room, copied in copies.items():
            cat.tables[b"CELL"][copied] = dict(cat.tables[b"CELL"][cat.cells[room]], edid=room + "Tier2")
        self.door_pair(0x7000, "wild", "dungeon")
        self.door_pair(0x7020, "wild", "cave", disabled=True)
        ways = [(desc(0x7000).lower(), copies["dungeon"].lower()), (desc(0x7020).lower(), copies["cave"].lower()),
                (desc(0x7000).lower(), "7ff:absent.esp")]
        for given, expected in ((ways, [True, False]), ((), [False, False])):
            with self.subTest(ways=len(given)):
                rows = self.kept_rows([("bandit", "dungeon"), ("bandit", "cave")])
                for row, room in zip(rows, ("dungeon", "cave")):
                    row["cell"] = copies[room]
                self.population.cut_unreachable(CAST.Cast(cat.tables), rows, given)
                self.assertEqual([row["keep"] for row in rows], expected)

    def test_a_tier_copy_that_is_a_worldspace_is_reached_the_same_way(self):
        # Bloated Man's Grotto is a worldspace and so are its copies. Only
        # interiors were looked up, so every enemy above its lowest tier was
        # cut, in five places (#10368).
        cat = self.catalogue
        copied = desc(0x7fa)
        cat.tables[b"WRLD"][copied] = {"edid": "GrottoTier3"}
        self.door_pair(0x7000, "wild", "dungeon")
        rows = self.kept_rows([("bandit", "wild")])
        rows[0].update(cell=desc(0x7fb), world=copied)
        self.population.cut_unreachable(CAST.Cast(cat.tables), rows, [(desc(0x7000).lower(), copied.lower())])
        self.assertTrue(rows[0]["keep"])

    def test_every_way_in_leads_into_each_tiers_copy_of_its_room(self):
        table = json.loads((ROOT / "game" / "data" / "dungeon-tiers.json").read_text(encoding="utf-8"))
        ways = self.population.dungeon_ways_in()
        for place in table["places"]:
            for tier, copy_ in (place.get("copies") or {}).items():
                entered = {door for door, room in ways if room in {c.lower() for c in copy_["cells"].values()}}
                self.assertEqual(entered, {door.lower() for door in place["waysIn"]}, (place["name"], tier))
                self.assertTrue(entered, (place["name"], tier))

    def test_a_room_the_tier_table_names_is_a_dungeon_where_its_location_does_not_say_so(self):
        # Fort Dunstad's location is a military fort and no dungeon, so its
        # enemies were cut as people of an ordinary building, in every tier.
        cat = self.catalogue
        cat.location("fort", "FortDunstadLocation", "LocTypeMilitaryFort", "hold")
        cat.tables[b"CELL"][cat.cells["fort"]]["interior"] = True
        context = CAST.Cast(cat.tables)
        context.habitat_annotations = {}
        ref, actor = cat.placement("bandit", "fort", 0x3700)
        self.assertFalse(self.population.classify(context, ref, actor)["keep"])
        self.population.tier_rooms_are_dungeons(context, {cat.cells["fort"].lower(): 2, cat.cells["cave"].lower(): 2})
        policy = self.population.classify(context, ref, actor)
        self.assertEqual((policy["keep"], policy["habitat"], policy["location"]),
                         (True, "dungeon", cat.locations["fort"]))
        self.assertEqual(set(context.habitat_annotations), {cat.cells["fort"]}, "a cave stays a cave")

    def test_a_tier_room_is_a_dungeon_in_a_town_a_bandit_camp_and_a_worldspace(self):
        # Dawnstar Sanctuary's location is a town, where no enemy stays;
        # Ustengrav's is a bandit camp, which holds 7 at any tier; and Ancestor
        # Glade is open ground, 4 to a square (#10368).
        for keyword in ("LocTypeTown", "LocTypeBanditCamp", None):
            with self.subTest(keyword=keyword):
                self.setUp()
                cat = self.catalogue
                if keyword:
                    cat.location("fort", "SomeLocation", keyword, "hold")
                    cat.tables[b"CELL"][cat.cells["fort"]]["interior"] = True
                    room, where = cat.cells["fort"], "fort"
                else:
                    room, where = desc(0x7fa), "wild"
                    cat.tables[b"WRLD"][room] = {"edid": "Glade"}
                    cat.tables[b"CELL"][cat.cells["wild"]]["world"] = room
                context = CAST.Cast(cat.tables)
                context.habitat_annotations = {}
                ref, actor = cat.placement("bandit", where, 0x3700)
                if not keyword:
                    actor["world"] = room
                self.assertNotEqual(self.population.classify(context, ref, actor)["habitat"], "dungeon")
                self.population.tier_rooms_are_dungeons(context, {room.lower(): 2}, {room.lower(): "19429:Skyrim.esm"})
                policy = self.population.classify(context, ref, actor)
                self.assertEqual((policy["keep"], policy["habitat"], policy["location"]),
                                 (True, "dungeon", "19429:Skyrim.esm"))

    def test_a_dremora_is_an_enemy(self):
        # Its race is a person's and its faction is its own, so the Shrine of
        # Mehrunes Dagon kept none of its Dremora and no Dremora lord (#9584).
        self.assertTrue(self.population.ENEMY_FACTIONS.search("DremoraFaction"))

    def test_the_faction_somebody_sells_through_is_no_side_they_fight_on(self):
        # The Dremora Merchant (1eeb1:Dragonborn.esm) is in this vendor faction
        # and in no Dremora one. Reading its name as a side cut that trader,
        # whom the roster's history names, and stopped main's content build
        # on 28 Dec 2026 (#10494).
        cat = self.catalogue
        shop, side = desc(0x4f0), desc(0x4f1)
        cat.tables[b"FACT"][shop] = {"edid": "DLC2DremoraMerchantFaction", "flags": CAST.VENDOR, "sells": desc(0x900)}
        cat.tables[b"FACT"][side] = {"edid": "DremoraFaction", "flags": 0, "sells": None}
        ref, actor = cat.placement("vendor", "city", 0x3710)
        person = cat.tables[b"NPC_"][actor["base"]]
        for sides, role in (({shop: 0}, "trader"), ({shop: 0, side: 0}, "cut")):
            person["factions"] = list(sides.items())
            context = CAST.Cast(cat.tables)
            context.habitat_annotations = {}
            result = self.population.classify(context, ref, actor)
            self.assertEqual((result["role"], result["keep"]), (role, role == "trader"), result["reason"])

    def test_white_river_watch_cave_does_not_share_the_camp_budget(self):
        # Seven enemies in the cave and three on the road share Skyrim's
        # location. The hunters' wolf is a published target in the cave.
        room, place = desc(0x151f9), desc(0x192c5)
        tiers, _ = self.population.dungeon_tier_rooms()
        self.assertEqual(tiers[room.lower()], 1)
        places = json.loads((ROOT / "records/npc-habitats.json").read_text(encoding="utf-8"))["places"]
        annotation = next(row for row in places if row["form"] == room)
        self.assertEqual((annotation["habitat"], annotation["location"]), ("dungeon", place))
        self.assertFalse(any(row["form"] == place for row in places))
        def resident(ref, inside, role="enemy"):
            return {"ref": desc(ref), "location": place, "keep": True, "role": role,
                    "cell": room if inside else desc(0xd74),
                    "habitat": annotation["habitat"] if inside else "bandit-camp",
                    "tier": tiers[room.lower()] if inside else None}
        inside = [resident(i, True) for i in range(7)] + [resident(0x86a88, True, "animal")]
        outside = [resident(i, False) for i in range(7, 10)]
        self.population.assign_caps(inside + outside, {desc(0x86a88)})
        self.assertTrue(all(row["keep"] for row in inside + outside))
        self.assertEqual({row["cap"] for row in inside}, {14})
        self.assertEqual({row["cap"] for row in outside}, {7})

    def test_no_giant_lives_in_a_camp_the_designer_left_abandoned(self):
        # Bleakwind Basin and Secunda's Kiss (#9582). The animals stay as they were.
        places = json.loads((ROOT / "records/npc-habitats.json").read_text(encoding="utf-8"))["places"]
        self.assertEqual({row["form"] for row in places if row["habitat"] == "abandoned"},
                         {desc(0x18eeb), desc(0x1929a)})
        cat = self.catalogue
        context = CAST.Cast(cat.tables)
        context.habitat_annotations = {cat.locations["giant"]: {
            "habitat": "abandoned", "location": cat.locations["giant"]}}
        for base, keep, habitat in (("giant", False, "abandoned"), ("bandit", False, "abandoned"),
                                    ("wolf", True, "giant-camp")):
            ref, actor = cat.placement(base, "giant", 0x1000)
            result = self.population.classify(context, ref, actor)
            self.assertEqual((result["keep"], result["habitat"]), (keep, habitat), base)

    def test_what_skyrim_stood_at_an_outdoor_camp_is_cut(self):
        # The camp's own enemies by tier stand there (#9587, dungeon-camps.json).
        camps = json.loads((ROOT / "game/data/dungeon-camps.json").read_text(encoding="utf-8"))["camps"]
        out = [ref for camp in camps for ref in camp["out"]]
        self.assertEqual((len(out), self.population.camp_out()), (40, set(out)))
        cat = self.catalogue
        ref, actor = cat.placement("bandit", "dungeon", 0x1000)
        self.assertTrue(self.population.classify(CAST.Cast(cat.tables), ref, actor)["keep"])
        with mock.patch.object(self.population, "camp_out", lambda: {ref}):
            result = self.population.classify(CAST.Cast(cat.tables), ref, actor)
        self.assertEqual((result["keep"], result["reason"]),
                         (False, "An outdoor camp with tiers stands here, and has enemies of its own"))

    def test_a_door_switched_off_at_the_start_leads_nowhere(self):
        # Its own flag, or an enable parent that is off (Cast.off): the game
        # starts it hidden, and no quest here switches it on.
        self.door_pair(0x7000, "wild", "dungeon", disabled=True)
        self.door_pair(0x7010, "wild", "sewer", enableParent=desc(0x7100))
        self.catalogue.tables[b"REFR"][desc(0x7100)] = {"disabled": True}
        self.door_pair(0x7020, "wild", "cave", deleted=True)
        rows = self.kept_rows([("bandit", "dungeon"), ("bandit", "sewer"), ("bandit", "cave")])
        self.population.cut_unreachable(CAST.Cast(self.catalogue.tables), rows)
        self.assertEqual([row["keep"] for row in rows], [False, False, False])
        # The same sewer door with its parent on leads in.
        self.catalogue.tables[b"REFR"][desc(0x7100)] = {"disabled": False}
        rows = self.kept_rows([("bandit", "sewer")])
        self.population.cut_unreachable(CAST.Cast(self.catalogue.tables), rows)
        self.assertTrue(rows[0]["keep"])

    def test_an_override_that_takes_a_teleport_away_closes_the_door(self):
        self.door_pair(0x7000, "wild", "dungeon")
        self.catalogue.tables[b"REFR"][desc(0x7000)]["teleport"] = None
        rows = self.kept_rows([("bandit", "dungeon")])
        self.population.cut_unreachable(CAST.Cast(self.catalogue.tables), rows)
        self.assertFalse(rows[0]["keep"])

    def test_a_world_a_kept_ride_stops_in_is_reached_by_the_ride(self):
        # Solstheim has no door from Tamriel: its ferry and its ship are how
        # people get there, so a world with a kept ride stop counts, and so
        # does every place its doors lead into.
        island = desc(0x502)
        self.catalogue.tables[b"WRLD"][island] = {"edid": "DLC2SolstheimWorld"}
        self.catalogue.location("shore", "RavenRockLocation", "LocTypeWilderness", None)
        self.catalogue.tables[b"CELL"][self.catalogue.cells["shore"]]["world"] = island
        self.make_transport()
        self.door_pair(0x7000, "shore", "cave")
        rows = self.kept_rows([("wolf", "shore"), ("bandit", "cave")])
        self.population.cut_unreachable(CAST.Cast(self.catalogue.tables), rows)
        self.assertEqual([row["keep"] for row in rows], [False, False], "No ride, no door: nobody gets there")
        rows = self.kept_rows([("transport", "shore"), ("wolf", "shore"), ("bandit", "cave")])
        self.population.cut_unreachable(CAST.Cast(self.catalogue.tables), rows)
        self.assertEqual([row["keep"] for row in rows], [True, True, True])

    def test_a_child_world_behind_a_city_gate_is_reached(self):
        # The city's own worldspace (WhiterunWorld) is an exterior behind a
        # door in Tamriel: the place is the world, not the cell.
        self.door_pair(0x7000, "wild", "city")
        rows = self.kept_rows([("vendor", "city")])
        self.population.cut_unreachable(CAST.Cast(self.catalogue.tables), rows)
        self.assertTrue(rows[0]["keep"])

    def test_guards_and_courts_are_cut_from_city_and_open_world_town(self):
        for habitat in ("city", "town"):
            for base in ("guard", "court"):
                with self.subTest(base=base, habitat=habitat):
                    self.classify(base, habitat, False)

    def test_real_vendor_membership_survives_but_negative_rank_is_not_membership(self):
        self.classify("vendor", "city", True)
        self.catalogue.base("negative_vendor", "NegativeVendor", "NordRace",
                            ["ServicesWhiterunGeneralGoods"], -1)
        self.classify("negative_vendor", "city", False)

    def test_job_faction_and_owner_flag_without_vendor_list_do_not_make_traders(self):
        for faction in ("JobMerchantFaction", "WhiterunBanneredMareFaction"):
            self.catalogue.base("fake_vendor", "NotAGuildVendor", "NordRace", [faction])
            with self.subTest(faction=faction):
                self.classify("fake_vendor", "city", False)

    def test_a_trader_whose_looks_come_from_a_leveled_list_is_still_a_trader(self):
        # From #8164 a vendor that takes its traits from a list of townsfolk
        # was judged as the townsperson, cut, and every content build stopped
        # at MerchantRoster's check that each guild merchant is kept.
        self.catalogue.base("towny", "EncTownsperson", "NordRace")
        looks = desc(0x950)
        self.catalogue.tables[b"LVLN"][looks] = {"edid": "LCharTownsfolk",
                                                 "entries": [self.catalogue.bases["towny"]]}
        vendor = self.catalogue.base("looks_vendor", "ListLooksMerchant", "NordRace",
                                     ["ServicesWhiterunGeneralGoods"])
        self.catalogue.tables[b"NPC_"][vendor].update(template=looks, uses=CAST.USE_TRAITS)
        ref, actor = self.catalogue.placement("looks_vendor", "city")
        policy, placed = self.population.pick_draw(CAST.Cast(self.catalogue.tables), ref, actor)
        self.assertEqual((policy["role"], policy["keep"]), ("trader", True), policy)
        self.assertEqual(placed["base"], vendor, "the vendor keeps the base the plugins place")
        self.assertNotIn("listBase", policy, "Thornswood-Last.esp must not repoint a trader")

    def test_a_creature_spot_still_draws_from_its_leveled_list(self):
        wolves = desc(0x951)
        self.catalogue.tables[b"LVLN"][wolves] = {"edid": "LCharWolf",
                                                  "entries": [self.catalogue.bases["wolf"]]}
        spot = self.catalogue.base("wolf_spot", "EncWolfSpot", "WolfRace")
        self.catalogue.tables[b"NPC_"][spot].update(template=wolves, uses=CAST.USE_TRAITS)
        ref, actor = self.catalogue.placement("wolf_spot", "wild")
        policy, placed = self.population.pick_draw(CAST.Cast(self.catalogue.tables), ref, actor)
        self.assertTrue(policy["keep"], policy)
        self.assertEqual(placed["base"], self.catalogue.bases["wolf"])
        self.assertEqual(policy["listBase"], spot)

    def test_bandit_and_giant_camps_survive_outside_the_city(self):
        self.classify("bandit", "bandit", True)
        self.classify("giant", "giant", True)
        self.classify("wolf", "wild", True)
        self.classify("bear", "wild", True)

    def test_camp_enemies_and_predators_do_not_belong_on_city_streets(self):
        for base in ("bandit", "giant", "wolf", "bear"):
            with self.subTest(base=base):
                self.classify(base, "city", False)

    def test_dungeon_and_sewer_habitats_override_their_city_parent(self):
        for habitat in ("dungeon", "sewer"):
            for base in ("bandit", "wolf"):
                with self.subTest(base=base, habitat=habitat):
                    self.classify(base, habitat, True)

    def test_farms_keep_domestic_animals_and_reject_a_bear(self):
        self.classify("cow", "farm", True)
        self.classify("chicken", "farm", True)
        self.classify("bear", "farm", False)

    def test_templates_supply_race_and_vendor_factions_instead_of_leftover_traits(self):
        child = self.catalogue.base("thin_vendor", "ThinVendor", "WolfRace",
                                   ["GuardFactionWhiterun"])
        self.catalogue.tables[b"NPC_"][child].update({
            "template": self.catalogue.bases["vendor"],
            "uses": CAST.USE_TRAITS | CAST.USE_FACTIONS})
        self.classify("thin_vendor", "city", True)
        child = self.catalogue.base("thin_bear", "ThinBear", "CowRace")
        self.catalogue.tables[b"NPC_"][child].update({
            "template": self.catalogue.bases["bear"], "uses": CAST.USE_TRAITS})
        self.classify("thin_bear", "farm", False)

    def test_leveled_template_resolves_its_real_vendor_traits(self):
        level = desc(0x900)
        self.catalogue.tables[b"LVLN"][level] = {"entries": [self.catalogue.bases["vendor"]]}
        child = self.catalogue.base("leveled_vendor", "LeveledVendor", "WolfRace")
        self.catalogue.tables[b"NPC_"][child].update({
            "template": level, "uses": CAST.USE_TRAITS | CAST.USE_FACTIONS})
        self.classify("leveled_vendor", "city", True)

    def test_winning_reference_changes_are_classified_once_from_the_current_row(self):
        ref, row = self.catalogue.placement("guard", "city")
        self.catalogue.tables[b"ACHR"][ref] = dict(row, base=self.catalogue.bases["vendor"])
        context = CAST.Cast(self.catalogue.tables)
        result = self.population.classify(context, ref, self.catalogue.tables[b"ACHR"][ref])
        self.assertTrue(result["keep"])
        self.assertEqual(len(self.catalogue.tables[b"ACHR"]), 1)

    def test_city_domestic_cap_uses_shared_deterministic_reference_order(self):
        rows = []
        for index in range(9):
            ref, actor = self.catalogue.placement("chicken", "city", 0x1000 + index)
            result = self.population.classify(CAST.Cast(self.catalogue.tables), ref, actor)
            self.assertTrue(result["keep"], "The cap must limit suitable animals, not remove them all")
            rows.append({**actor, **result, "ref": ref, "species": "chicken"})
        reordered = list(reversed(copy.deepcopy(rows)))
        self.population.assign_caps(rows)
        self.population.assign_caps(reordered)
        expected = set(sorted(row["ref"] for row in rows)[:6])
        self.assertEqual({row["ref"] for row in rows if row["keep"]}, expected)
        self.assertEqual({row["ref"] for row in reordered if row["keep"]}, expected)
        self.assertTrue(all(row["reason"] for row in rows if not row["keep"]))


    def make_transport(self, unique=False):
        faction = desc(0x950)
        self.catalogue.factions["CarriageSystemFaction"] = faction
        self.catalogue.tables[b"FACT"][faction] = {
            "edid": "CarriageSystemFaction", "flags": 0, "sells": None}
        base = self.catalogue.base("transport", "NamedCarriageDriver", "NordRace",
                                   ["CarriageSystemFaction"])
        if unique:
            self.catalogue.tables[b"NPC_"][base]["acbs"] = CAST.UNIQUE
        return base

    def test_unique_named_animals_and_enemy_leaders_are_cut(self):
        for key, edid, race, factions in (
            ("named_bear", "NamedBrownBear", "BearBrownRace", []),
            ("named_wolf", "NamedWolf", "WolfRace", []),
            ("named_bandit", "NamedBanditLeader", "NordRace", ["BanditFaction"]),
        ):
            base = self.catalogue.base(key, edid, race, factions)
            self.catalogue.tables[b"NPC_"][base]["acbs"] = CAST.UNIQUE
            with self.subTest(base=key):
                self.classify(key, "wild", False)

    def test_generic_unflagged_bear_and_bandit_chief_remain(self):
        self.catalogue.base("chief", "BanditChief", "NordRace", ["BanditFaction"])
        self.classify("bear", "wild", True)
        self.classify("chief", "bandit", True)

    def test_the_kinds_of_the_six_areas_are_no_persons(self):
        # #10508: Ashfallow Citadel's, Fahlbtharz' and Nchardak's own enemies.
        for name in ("Morag Tong Assassin", "Dwarven Ballista", "Oil Spider"):
            with self.subTest(name=name):
                self.setUp()
                self.catalogue.base("kind", "DLC2LvlKind", "NordRace", ["BanditFaction"])
                self.catalogue.tables[b"NPC_"][self.catalogue.bases["kind"]]["name"] = name
                self.classify("kind", "dungeon", True)

    def test_old_thalmor_titles_are_cut_without_a_unique_flag(self):
        for name in ("Thalmor Justiciar", "Thalmor Soldier", "Thalmor Wizard"):
            with self.subTest(name=name):
                self.setUp()
                self.catalogue.base("thalmor", "EncThalmor", "NordRace", ["BanditFaction"])
                self.catalogue.tables[b"NPC_"][self.catalogue.bases["thalmor"]]["name"] = name
                self.classify("thalmor", "wild", False)

    def test_the_justiciars_the_content_build_makes_stand(self):
        # Dawnstar Sanctuary's, by the designer's list (#9584).
        self.catalogue.base("thalmor", "ThornswoodThalmorJusticiarMelee1H", "NordRace", ["BanditFaction"])
        self.catalogue.tables[b"NPC_"][self.catalogue.bases["thalmor"]]["name"] = "Thalmor Justiciar"
        self.classify("thalmor", "dungeon", True)

    def test_unique_named_guild_traders_and_transport_are_preserved(self):
        self.catalogue.tables[b"NPC_"][self.catalogue.bases["vendor"]]["acbs"] = CAST.UNIQUE
        self.make_transport(unique=True)
        self.classify("vendor", "city", True)
        self.classify("transport", "wild", True)

    def test_interior_catacombs_override_a_city_location_without_dungeon_keyword(self):
        cell = self.catalogue.tables[b"CELL"][self.catalogue.cells["dungeon"]]
        cell.update(edid="WhiterunCatacombs", location=self.catalogue.locations["city"])
        ref, actor = self.catalogue.placement("bandit", "dungeon")
        actor["location"] = self.catalogue.locations["city"]
        context = CAST.Cast(self.catalogue.tables)
        (ROOT/'temp').mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='npc-catacomb-', dir=ROOT/'temp') as folder:
            path = pathlib.Path(folder)/'habitats.json'
            path.write_text(json.dumps({'version':1,'places':[{'form':actor['cell'],'recordType':'CELL',
                'habitat':'dungeon','reason':'Explicit fixture catacomb below the city.'}]}),encoding='utf8')
            context.habitat_annotations = self.population.read_habitat_annotations(path,context)
        result = self.population.classify(context, ref, actor)
        self.assertTrue(result["keep"], result)
        self.assertEqual(result["habitat"], "dungeon")

    def test_hostile_vendor_faction_combination_does_not_make_a_city_guild_trader(self):
        self.catalogue.base("hostile_vendor", "HostileShopBandit", "NordRace",
                            ["BanditFaction", "ServicesWhiterunGeneralGoods"])
        self.classify("hostile_vendor", "city", False)

    def test_transport_stop_outside_city_world_survives_city_location_parent(self):
        self.make_transport()
        self.catalogue.location("stop", "WhiterunStableCarriageStop", "LocTypeWilderness", "city")
        result = self.classify("transport", "stop", True)
        self.assertEqual(result["role"], "transport")
        ref, actor = self.catalogue.placement("transport", "stop", 0x1001)
        actor["world"] = self.catalogue.city_world
        self.catalogue.tables[b"CELL"][actor["cell"]]["world"] = self.catalogue.city_world
        result = self.population.classify(CAST.Cast(self.catalogue.tables), ref, actor)
        self.assertFalse(result["keep"], "Transport stops inside the city world remain cut")

    # ---- #7482: one creature per leveled spot, and cave creatures stay underground.

    def race(self, edid, number):
        key = desc(number)
        self.catalogue.races[edid] = key
        self.catalogue.tables[b"RACE"][key] = {"edid": edid, "keywords": []}
        return key

    def leveled(self, key, edid, entries, number):
        """A list of entries (base keys or list ids) and a head that takes its traits from it."""
        lvl = desc(number)
        self.catalogue.tables[b"LVLN"][lvl] = {"edid": edid + "List", "entries": [
            self.catalogue.bases.get(e, e) for e in entries]}
        head = self.catalogue.base(key, edid, "NordRace")
        self.catalogue.tables[b"NPC_"][head].update(template=lvl, uses=CAST.USE_TRAITS | CAST.USE_BASE_DATA)
        return lvl

    def creatures(self):
        self.race("ChaurusRace", 0x2e0)
        self.race("MudcrabRace", 0x2e1)
        self.race("FalmerRace", 0x2e2)
        self.race("DwarvenSpiderRace", 0x2e3)
        self.catalogue.base("chaurus", "EncChaurus", "ChaurusRace")
        self.catalogue.base("mudcrab", "EncMudcrab", "MudcrabRace")
        self.catalogue.base("falmer", "EncFalmer", "FalmerRace")
        self.catalogue.base("automaton", "EncDwarvenSpider", "DwarvenSpiderRace")

    def pick(self, key, location, index=0x1000):
        ref, actor = self.catalogue.placement(key, location, index)
        policy, drawn = self.population.pick_draw(CAST.Cast(self.catalogue.tables), ref, actor)
        return policy, drawn

    def test_cave_creatures_are_kept_only_under_the_ground(self):
        self.creatures()
        for key in ("chaurus", "falmer", "automaton"):
            with self.subTest(creature=key):
                result = self.classify(key, "wild", False)
                self.assertEqual(result["reason"],
                                 "Cave creatures live under the ground, never out in the open or in a building")
                self.classify(key, "farm", False, 0x1001)
                self.classify(key, "cave", True, 0x1002)
                self.classify(key, "dungeon", True, 0x1003)
                self.classify(key, "sewer", True, 0x1004)
        # Blackreach is open ground in a world under the ground.
        self.catalogue.tables[b"WRLD"][self.catalogue.world]["edid"] = "Blackreach"
        self.classify("falmer", "wild", True, 0x1005)
        self.classify("wolf", "wild", True, 0x1006)

    def test_a_leveled_spot_draws_only_a_creature_that_belongs_where_it_stands(self):
        # LvlAnimalMarshPredator: a chaurus among the marsh's creatures.
        self.creatures()
        self.leveled("marsh", "LvlAnimalMarshPredator", ["chaurus", "mudcrab", "chaurus"], 0x950)
        for index in range(40):
            policy, drawn = self.pick("marsh", "wild", 0x3000 + index)
            self.assertTrue(policy["keep"], policy)
            self.assertEqual(drawn["base"], self.catalogue.bases["mudcrab"])
            self.assertEqual(policy["species"], "mudcrab")
            self.assertEqual(policy["listBase"], self.catalogue.bases["marsh"])
        policy, drawn = self.pick("marsh", "cave", 0x3100)
        self.assertTrue(policy["keep"])
        self.assertIn(drawn["base"], {self.catalogue.bases["mudcrab"], self.catalogue.bases["chaurus"]})

    def test_published_target_draw_keeps_its_species_and_role(self):
        self.leveled("predator", "LvlAnimalForestPredator", ["bear", "wolf"], 0x951)
        ref, actor = self.catalogue.placement("predator", "wild", 0x3200)
        context = CAST.Cast(self.catalogue.tables)
        policy, drawn = self.population.pick_draw(context, ref, actor, ("animal", "wolf"))
        self.assertTrue(policy["keep"])
        self.assertEqual(drawn["base"], self.catalogue.bases["wolf"])
        self.assertEqual(policy["listBase"], self.catalogue.bases["predator"])
        with self.assertRaisesRegex(ValueError, "Published quest target"):
            self.population.pick_draw(context, ref, actor, ("animal", "goat"))

    def test_one_of_our_own_people_stays_ours_whoever_it_draws(self):
        # #10508: a Justiciar draws its looks from Skyrim's soldiers, whom the
        # catalogue cuts, so not one of ours stood in any dungeon.
        own = "ThornswoodThalmorJusticiarMelee1H"
        self.catalogue.base("soldier", "EncThalmor01Melee1HM", "NordRace", ["BanditFaction"])
        self.catalogue.tables[b"NPC_"][self.catalogue.bases["soldier"]]["name"] = "Thalmor Soldier"
        for edid, kept in ((own, True), ("LvlThalmorMelee1H", False)):
            with self.subTest(head=edid):
                self.leveled("guard", edid, ["soldier"], 0x955)
                self.assertEqual(self.pick("guard", "dungeon")[0]["keep"], kept)

    def test_a_tiers_people_fight_for_the_side_of_whom_the_table_names(self):
        # #10508: a cultist the Temple of Miraak's spots draw is in no faction
        # that fights people; the head its spot names is.
        self.catalogue.base("draw", "DLC2EncCultist03NordM", "NordRace")
        self.catalogue.tables[b"NPC_"][self.catalogue.bases["draw"]]["name"] = "Cultist"
        self.leveled("cultist", "DLC2LvlCultist", ["draw"], 0x956)
        head = self.catalogue.tables[b"NPC_"][self.catalogue.bases["cultist"]]
        self.catalogue.base("bandit-side", "BanditSide", "NordRace", ["BanditFaction"])
        head["factions"] = self.catalogue.tables[b"NPC_"][self.catalogue.bases["bandit-side"]]["factions"]
        ref, actor = self.catalogue.placement("cultist", "dungeon", 0x3700)
        context = CAST.Cast(self.catalogue.tables)
        self.assertFalse(self.population.pick_draw(context, ref, actor)[0]["keep"])
        context.habitat_annotations = {}
        self.population.tier_rooms_are_dungeons(context, {actor["cell"].lower(): 3})
        self.assertTrue(self.population.pick_draw(context, ref, actor)[0]["keep"])

    def test_a_tier_boss_draws_only_the_species_its_row_names(self):
        # #8854: LCharDraugrBoss ends in a list that draws dragon priests, so a
        # boss the door calls a draugr lord could stand as a dragon priest.
        self.race("DraugrRace", 0x2e4)
        self.race("DragonPriestRace", 0x2e5)
        self.catalogue.base("draugrlord", "EncDraugr05Boss1H", "DraugrRace")
        self.catalogue.base("priest", "EncDragonPriest", "DragonPriestRace")
        self.leveled("boss", "LvlDraugrBossMale", ["draugrlord", "priest", "priest"], 0x953)
        context = CAST.Cast(self.catalogue.tables)
        drew = set()
        for index in range(40):
            ref, actor = self.catalogue.placement("boss", "dungeon", 0x3400 + index)
            policy, drawn = self.population.pick_draw(context, ref, actor, ("enemy", "draugr"), "The boss of a dungeon tier")
            self.assertTrue(policy["keep"], policy)
            drew.add(drawn["base"])
        self.assertEqual(drew, {self.catalogue.bases["draugrlord"]})
        free = set()
        for index in range(40):
            ref, actor = self.catalogue.placement("boss", "dungeon", 0x3400 + index)
            free.add(self.population.pick_draw(context, ref, actor)[1]["base"])
        self.assertIn(self.catalogue.bases["priest"], free, "without the row's species the list draws its priests")
        ref, actor = self.catalogue.placement("boss", "dungeon", 0x3500)
        with self.assertRaisesRegex(ValueError, "The boss of a dungeon tier"):
            self.population.pick_draw(context, ref, actor, ("enemy", "falmer"), "The boss of a dungeon tier")

    def test_a_tier_boss_that_is_switched_off_is_cut_and_asked_for_no_species(self):
        # #10060: Folgunthur's stand-in boss is off while Mikrul is there (its
        # enable parent, opposite), Geirmund's Hall's by its own flag. Each was
        # asked for a draugr it may not draw, and the content build stopped.
        self.race("DraugrRace", 0x2e4)
        self.catalogue.base("draugrlord", "EncDraugr05Boss1H", "DraugrRace")
        self.leveled("boss", "LvlDraugrBossMale", ["draugrlord"], 0x953)
        kinds = {self.catalogue.cells["dungeon"].lower(): ("draugr", {self.catalogue.bases["boss"], None})}
        placed = {}
        for name, index in (("named", 0x3600), ("parented", 0x3601), ("flagged", 0x3602)):
            placed[name] = self.catalogue.placement("boss", "dungeon", index)
            placed[name][1]["boss"] = True
        placed["parented"][1].update(enableParent=placed["named"][0], opposite=True)
        placed["flagged"][1]["disabled"] = True
        context = CAST.Cast(self.catalogue.tables)
        target = lambda name: self.population.tier_boss_target(context, *placed[name], kinds)
        self.assertEqual(target("named"), ("enemy", "draugr"))
        policy, _ = self.population.pick_draw(context, *placed["named"], target("named"), "The boss of a dungeon tier")
        self.assertTrue(policy["keep"], policy)
        for name in ("parented", "flagged"):
            with self.subTest(boss=name):
                self.assertIsNone(target(name))
                policy, _ = self.population.pick_draw(context, *placed[name], target(name))
                self.assertFalse(policy["keep"])
                self.assertEqual(policy["reason"], "Deleted or initially switched off")
        placed["named"][1]["boss"] = False
        self.assertEqual(target("named"), ("enemy", "draugr"), "whoever else is on the boss's own list is held to it")
        self.leveled("other", "LvlDraugrMelee", ["draugrlord"], 0x954)
        placed["named"][1]["base"] = self.catalogue.bases["other"]
        self.assertIsNone(target("named"), "anybody on another list draws as before")

    def test_the_tier_table_names_the_draugr_lords_species_in_every_room_they_lead(self):
        table = json.loads((ROOT / "game" / "data" / "dungeon-tiers.json").read_text(encoding="utf-8"))
        kinds = self.population.dungeon_boss_kinds()
        led = 0
        for place in table["places"]:
            for tier, row in (place.get("bosses") or {}).items():
                if row["base"] != "b7988:Skyrim.esm":
                    continue
                self.assertEqual(row.get("species"), "draugr", place["name"])
                cells = place["cells"] if int(tier) == place["tiers"][0] else place["copies"][tier]["cells"].values()
                for cell in cells:
                    self.assertEqual(kinds.get(cell.lower()), ("draugr", {row["base"], row.get("ambush")}),
                                     (place["name"], tier, cell))
                    led += 1
        self.assertGreater(led, 0)

    def test_each_spot_keeps_one_creature_and_spots_share_the_list_out(self):
        self.leveled("predator", "LvlAnimalForestPredator", ["wolf", "bear"], 0x951)
        picks = {}
        for index in range(60):
            policy, drawn = self.pick("predator", "wild", 0x3200 + index)
            again, same = self.pick("predator", "wild", 0x3200 + index)
            self.assertEqual(drawn["base"], same["base"], "A spot draws the same creature on every build")
            picks[desc(0x3200 + index)] = drawn["base"]
        self.assertEqual(set(picks.values()), {self.catalogue.bases["wolf"], self.catalogue.bases["bear"]})

    def test_a_list_inside_a_list_and_an_entry_drawn_from_a_list_are_read_through(self):
        self.creatures()
        inner = self.leveled("inner", "LvlInner", ["mudcrab"], 0x952)
        thin = self.catalogue.base("thin", "EncThinCrab", "NordRace")
        self.catalogue.tables[b"NPC_"][thin].update(template=inner, uses=CAST.USE_TRAITS)
        self.leveled("outer", "LvlOuter", [inner, "thin", "chaurus"], 0x953)
        context = CAST.Cast(self.catalogue.tables)
        draws = self.population.list_draws(context, self.catalogue.bases["outer"])
        self.assertEqual(draws, [self.catalogue.bases["mudcrab"], self.catalogue.bases["mudcrab"],
                                 self.catalogue.bases["chaurus"]])
        self.assertIsNone(self.population.list_draws(context, self.catalogue.bases["wolf"]))
        # A head that takes its traits from another NPC_, not a list, is no leveled spot.
        plain = self.catalogue.base("plain", "EncPlainWolf", "NordRace")
        self.catalogue.tables[b"NPC_"][plain].update(template=self.catalogue.bases["wolf"], uses=CAST.USE_TRAITS)
        self.assertIsNone(self.population.list_draws(context, plain))

    def test_a_spot_none_of_whose_creatures_belongs_is_cut(self):
        self.creatures()
        self.leveled("deep", "LvlFalmerMelee", ["falmer", "chaurus"], 0x954)
        policy, drawn = self.pick("deep", "wild")
        self.assertFalse(policy["keep"])
        self.assertEqual(policy["reason"],
                         "Cave creatures live under the ground, never out in the open or in a building")
        self.assertEqual(drawn["base"], self.catalogue.bases["deep"])
        self.assertEqual(policy["listBase"], self.catalogue.bases["deep"])
        self.leveled("mixed", "LvlMixed", ["falmer", "wolf"], 0x956)
        policy, drawn = self.pick("mixed", "city", 0x1002)
        self.assertFalse(policy["keep"])
        self.assertEqual(policy["reason"], "No creature its leveled list draws belongs here")
        # A cut for the place itself keeps its own reason.
        ref, actor = self.catalogue.placement("deep", "cave", 0x1001)
        actor["startsDead"] = True
        policy, _ = self.population.pick_draw(CAST.Cast(self.catalogue.tables), ref, actor)
        self.assertEqual(policy["reason"], "Authored corpse, not a living encounter")

    def test_an_ambush_head_stays_an_ambush_whatever_it_draws(self):
        self.leveled("ambush", "LvlDraugrAmbushMelee1HMale", ["bandit"], 0x955)
        policy, drawn = self.pick("ambush", "dungeon")
        self.assertTrue(policy["keep"])
        self.assertTrue(policy["ambush"])
        self.assertEqual(drawn["base"], self.catalogue.bases["bandit"])

    def test_wilderness_bandits_have_a_shared_four_actor_tile_cap(self):
        rows = []
        for index in range(50):
            ref, actor = self.catalogue.placement("bandit", "wild", 0x2000 + index)
            actor["pos"] = (10.0 + index, 20.0, 0.0)
            result = self.population.classify(CAST.Cast(self.catalogue.tables), ref, actor)
            self.assertTrue(result["keep"], result)
            rows.append({**actor, **result, "ref": ref})
        reversed_rows = list(reversed(copy.deepcopy(rows)))
        self.population.assign_caps(rows)
        self.population.assign_caps(reversed_rows)
        expected = set(sorted(row["ref"] for row in rows)[:4])
        self.assertEqual({row["ref"] for row in rows if row["keep"]}, expected)
        self.assertEqual({row["ref"] for row in reversed_rows if row["keep"]}, expected)
        self.assertTrue(all(row["reason"] for row in rows if not row["keep"]))

    def test_a_rooms_boss_is_kept_ahead_of_the_encounter_cap(self):
        # #8105: the cap cut by form id and took the Bandit Chief at Pinewatch.
        # More than the cap, with the boss last by form id, so a cut by form id would take it.
        count = self.population.TIERS[1]["cap"] + 4
        rows = [{"ref": desc(0x3000 + i), "keep": True, "reason": "", "habitat": "dungeon",
                 "role": "enemy", "species": "bandit", "tier": 1, "location": desc(0x10),
                 "cell": desc(0x11), "boss": i == count - 1} for i in range(count)]
        self.population.assign_caps(rows)
        kept = [row for row in rows if row["keep"]]
        self.assertEqual(len(kept), self.population.TIERS[1]["cap"])
        self.assertIn(desc(0x3000 + count - 1), {row["ref"] for row in kept})

    def test_the_boss_mark_is_read_from_the_placed_actor(self):
        # Skyrim's Boss location ref type, the one the masters put on a boss.
        self.assertEqual(self.population.BOSS_TYPES, {"130f7:Skyrim.esm"})

    def test_a_worldspace_room_has_its_tier_its_cap_and_its_theme(self):
        # #9540: the actors of Labyrinthian's Chasm and of Morokei's chamber
        # stand in exterior cells, so they took the tier their levels made.
        rooms, _ = self.population.dungeon_tier_rooms()
        self.assertEqual(rooms["21edb:skyrim.esm"], 5)
        self.assertEqual(self.population.dungeon_boss_kinds()["21edb:skyrim.esm"][0], "dragonpriest")
        at = lambda world, cell: self.population.tier_room({"world": world, "cell": cell}, rooms)
        self.assertEqual(at("21edb:Skyrim.esm", "21eee:Skyrim.esm"), "21edb:skyrim.esm")
        self.assertEqual(at(None, "2F8001:Thornswood-Content.esp"), "2f8001:thornswood-content.esp")
        self.assertIsNone(at("3c:Skyrim.esm", "945e:Skyrim.esm"))
        row = {"habitat": "dungeon", "role": "animal", "species": "slaughterfish", "location": "19262:Skyrim.esm",
               "world": "21edb:Skyrim.esm", "cell": "21eee:Skyrim.esm", "pos": [0, 0, 0], "tier": 5, "dungeonTier": 5,
               "dungeonPlace": self.population.dungeon_room_places()["21edb:skyrim.esm"][0]}
        self.assertEqual(self.population.cap_bucket(row), ((("Labyrinthian", "tier", 5), "encounter"), 49))
        cat = self.catalogue
        cat.location("crypt", "LabyrinthianLocation", "LocTypeDraugrCrypt", "hold")
        enemy = {"keep": True, "role": "enemy", "species": "troll", "tier": 5, "cell": "21eee:Skyrim.esm",
                 "location": cat.locations["crypt"]}
        rows = [dict(enemy, world="21edb:Skyrim.esm"), dict(enemy, world="3c:Skyrim.esm", cell="945e:Skyrim.esm")]
        self.assertEqual(self.population.dungeon_themes(CAST.Cast(cat.tables), rows, {"21edb:skyrim.esm": 5}),
                         {"21edb:skyrim.esm": "barrow"})

    def test_each_tiered_room_takes_its_loot_theme_from_its_place(self):
        # #8104: the nearest location with a theme keyword wins; a room with
        # none takes the species most of its enemies are; 'general' is left out.
        cat = self.catalogue
        cat.location("crypt", "BleakFallsBarrowLocation", "LocTypeDraugrCrypt", "hold")
        cat.location("fort", "MorvunskarLocation", "LocTypeMilitaryFort", "hold")
        cat.tables[b"LCTN"][cat.locations["fort"]]["keywords"].append(cat.keywords["LocTypeWarlockLair"])
        cat.location("hideout", "PinewatchLocation", "LocTypeDungeon", "hold")
        cat.location("empty", "JaphetsFollyLocation", "LocTypeDungeon", "hold")
        cat.location("inner", "BleakFallsSanctumLocation", "LocTypeDungeon", "crypt")
        context = CAST.Cast(cat.tables)
        row = lambda cell, species, role="enemy", tier=1: {"keep": True, "role": role, "species": species,
                                                           "tier": tier, "cell": cat.cells[cell], "world": None}
        rows = [row("crypt", "nord"), row("fort", "breton"), row("hideout", "nord"), row("hideout", "nord"),
                row("hideout", "wolf"), row("inner", "draugr"), row("cave", "spider"),
                row("dungeon", "chicken", role="animal")]
        themes = self.population.dungeon_themes(context, rows, {cat.cells["empty"].lower(): 1})
        self.assertEqual(themes[cat.cells["crypt"].lower()], "barrow")
        self.assertEqual(themes[cat.cells["fort"].lower()], "warlock")
        self.assertEqual(themes[cat.cells["hideout"].lower()], "bandit")
        self.assertEqual(themes[cat.cells["inner"].lower()], "barrow")
        self.assertEqual(themes[cat.cells["cave"].lower()], "den")
        self.assertNotIn(cat.cells["empty"].lower(), themes)
        self.assertNotIn(cat.cells["dungeon"].lower(), themes)
        self.assertEqual([t for t, _ in self.population.THEMES][:2], ["barrow", "falmer"])


class AuthoredCorpsePolicyTests(unittest.TestCase):
    def test_removes_scenery_but_keeps_live_dependencies(self):
        last_spec = importlib.util.spec_from_file_location(
            "last_corpse_fixture", ROOT / "scripts/mods/Build-LastPlugin.py")
        last = importlib.util.module_from_spec(last_spec)
        last_spec.loader.exec_module(last)
        key = lambda number: ("skyrim.esm", number)
        corpse_reason = "Authored corpse, not a living encounter"
        catalogue = {"npcs": [{"ref": desc(number), "reason": corpse_reason}
                               for number in range(10, 17)]}
        corpus = {}
        source = types.SimpleNamespace(gid=key, data=lambda entry: corpus[entry.id])
        win = {}

        def add(tag, number, pairs=()):
            win[tag, key(number)] = types.SimpleNamespace(pi=0, flags=0, id=number)
            corpus[number] = last.pack_subrecords(pairs)

        def scripts(name, target=None):
            props = [{"name": b"body", "type": 1, "status": 1,
                      "value": {"fid": target, "alias": -1, "unused": 0}}] if target else []
            return last.vmad_write({"ver": 5, "fmt": 2, "quest": None, "rest": b"",
                                    "scripts": [{"name": name, "status": 0, "props": props}]})

        for number in range(10, 17):
            add(b"ACHR", number)
        add(b"ACHR", 11, [(b"VMAD", scripts(b"CorpseScene"))])
        add(b"QUST", 30, [(b"ALFR", struct.pack("<I", 12))])
        add(b"QUST", 31, [(b"ALFR", struct.pack("<I", 13))])
        add(b"REFR", 32, [(b"XESP", struct.pack("<II", 14, 0))])
        add(b"REFR", 33, [(b"XLKR", struct.pack("<II", 0, 15))])
        add(b"ACTI", 34, [(b"VMAD", scripts(b"Activator", 16))])

        def protected(action):
            return last.protected_authored_corpses(
                [source], win, catalogue, {"corpses": {"action": action}}, {key(31)})

        self.assertEqual(protected("remove-scenery"), {key(n) for n in (11, 12, 14, 15, 16)})
        self.assertEqual(protected("keep"), {key(n) for n in range(10, 17)})
        self.assertEqual(protected("remove-all"), set())

    def test_only_placed_corpse_models_are_removed(self):
        last = load_module("last_body_models", "../mods/Build-LastPlugin.py")
        policy = json.loads((ROOT / "game/data/last-plugin-policy.json").read_text(encoding="utf-8"))
        self.assertEqual(policy["corpses"]["action"], "remove-all")
        models = [
            (b"CONT", b"Clutter/Ruins/RuinsDeadDraugr06.nif"),
            (b"STAT", b"clutter/burntcorpses/CORPSE04.nif"),
            (b"ACTI", b"Clutter/NightMother/NMBody01.nif"),
            (b"MSTT", b"Effects/FXSpiderWebKitDinnerHumanGnd.nif"),
            (b"CONT", b"Clutter/Containers/Chest01/Chest01.nif"),
            (b"ACTI", b"Traps/DoorDeadBolt/DoorDeadBolt01.nif"),
            (b"NPC_", b"Clutter/Ruins/RuinsDeadDraugr06.nif"),
            (b"FLOR", b"Clutter/DeadAnimals/HangingRabbit01.nif"),
            (b"STAT", b"Clutter/Ruins/RuinsDeadDraugr06.nif.bak"),
        ]
        source = types.SimpleNamespace(data=lambda entry: entry.data)
        win = {}
        for index, (tag, model) in enumerate(models):
            data = last.pack_subrecords([(b"EDID", b"DeadBody"), (b"MODL", model + b"\x00")])
            win[tag, index] = types.SimpleNamespace(pi=0, flags=0, data=data)
        win[b"CONT", 9] = types.SimpleNamespace(pi=0, flags=last.DELETED, data=win[b"CONT", 0].data)
        self.assertEqual(set(last.corpse_bases([source], win, policy)), {0, 1, 2, 3})
        policy["corpses"]["action"] = "remove-scenery"
        self.assertFalse(last.corpse_bases([source], win, policy))


if __name__ == "__main__":
    unittest.main(verbosity=2)
