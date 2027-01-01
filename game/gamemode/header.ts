'use strict';
/*
 * Thornswood gamemode
 * ===================
 *
 * Loaded by skymp5-server through requireTemp(), which copies this file to a
 * temp directory and requires it there. Relative requires would break, so
 * all of its code is in this one file. The server watches the file
 * and hot-reloads on change; mp.clear() runs first, so re-registering
 * handlers at load time is correct and expected.
 *
 * This file is built. Its source is the TypeScript parts in game/gamemode,
 * joined in game/gamemode/order.json order by scripts/dev/Build-Gamemode.js
 * with their types stripped, so each line here is the same line of its part.
 * Change a part, never this file; Build-Gamemode.js --where <line> names the
 * part a line of this file is in.
 *
 * The event contract, read out of ScampServerListener::OnMpApiEvent:
 * the server looks up a function by name on the global `mp` object, calls it
 * with the event's arguments, and treats a returned `false` as "block this".
 * Returning undefined lets the event through. A handler that throws is logged
 * and the event proceeds, but do not rely on that: every handler here is
 * wrapped, because an exception on a hot path is a bad way to find a typo.
 *
 * Form ids cross the boundary as descriptors, "<low 24 bits in hex>:<plugin>",
 * so nothing here is baked to a load order position.
 */

// The staff files under game/data the gamemode reads at run time (#2873),
// carried here because the server runs this file from a temp folder with no
// data beside it. Built by scripts\dev\Build-StaffData.js; do not hand edit.
const STAFF_DATA = {
"dungeon-camps.json":{
  "issue": 9587,
  "decided": "Patrick, 27 Dec 2026, on the designer's 16 outdoor camps: \"when you walk a certain distance to it than it bring up the same door menu popup, you can than choose the tier, this only comes up like the dungeons if the camp is active otherwise the camp is empty\"; active, inactive and cooldown are the dungeons', there are no copies, and a second party that comes while people are fighting fights at the same tier and shares the same loot. The easiest tier's enemies stand at an active camp, and a higher tier brings more and makes all of them tougher.",
  "about": "The outdoor camps that offer a pick of tiers (game/gamemode/dungeon-camps.ts; docs/systems/dungeon-loot.md, Outdoor camps). ask, leave and inside are distances in game units (70 to a metre): within ask of the nearest enemy's spot along either axis the panel opens, past leave a person has left and is asked again when they come back, and within inside of a spot they are in the camp. A person sees an NPC two of the engine's 4,096 unit squares off at most, so ask is past that and nobody sees a tier's enemies appear. leash is how far an enemy goes from its spot. kinds: what a kind is called, boss, what one is called that guards an end chest (the guild's work there says it), and the NPCs it is, taken in turn. A camp: at is its middle, chests its containers that pay (end, the end chest, or chest), out what Skyrim stood there, which its own enemies replace (scripts/dev/Build-NpcPopulation.py), made, where Skyrim has no chest there, the one Thornswood-Content.esp places (its cell, spot and turn in degrees), wants how many of each kind each tier has and its boss, and reach, seeds and bossAt where the spots were looked for. spots is written by scripts/dev/Place-CampEnemies.py, which gives everybody a spot on Skyrim's own navmesh: change wants and run it, never spots by hand. front is where staff are put when they teleport to the camp: just past ask, so the panel opens as they walk up; the same script writes it. A spot's key is what the server's register and saves know its enemy by.",
  "ask": 8400,
  "leave": 14000,
  "inside": 2400,
  "leash": 1536,
  "kinds": {
    "bandit": {
      "word": "bandits",
      "base": [
        "39cff:Skyrim.esm",
        "37bfe:Skyrim.esm",
        "3de6f:Skyrim.esm",
        "39d03:Skyrim.esm",
        "37c02:Skyrim.esm",
        "1bcd8:Skyrim.esm",
        "3de70:Skyrim.esm",
        "39d33:Skyrim.esm"
      ]
    },
    "argonian-bandit": {
      "word": "Argonian bandits",
      "base": [
        "c3c9f:Skyrim.esm"
      ]
    },
    "bandit-chief": {
      "word": "bandits",
      "boss": "a bandit chief",
      "base": [
        "3dee2:Skyrim.esm"
      ]
    },
    "skeleton": {
      "word": "skeletons",
      "base": [
        "2d1de:Skyrim.esm",
        "2d1fc:Skyrim.esm",
        "2d1e0:Skyrim.esm",
        "2d1fd:Skyrim.esm"
      ]
    },
    "draugr": {
      "word": "draugr",
      "base": [
        "5593b:Skyrim.esm",
        "1ff2a:Skyrim.esm",
        "387c7:Skyrim.esm",
        "1fe8b:Skyrim.esm",
        "22400:Skyrim.esm",
        "38922:Skyrim.esm"
      ]
    },
    "draugr-overlord": {
      "word": "draugr",
      "boss": "a draugr overlord",
      "base": [
        "ddd57:Skyrim.esm"
      ]
    },
    "ghost": {
      "word": "ghosts",
      "boss": "a ghost",
      "base": [
        "9cb62:Skyrim.esm",
        "9cb62:Skyrim.esm",
        "e77da:Skyrim.esm"
      ]
    },
    "necromancer": {
      "word": "necromancers",
      "boss": "a necromancer",
      "base": [
        "551b0:Skyrim.esm",
        "551b8:Skyrim.esm",
        "551b1:Skyrim.esm",
        "551bb:Skyrim.esm"
      ]
    },
    "skeever": {
      "word": "skeevers",
      "base": [
        "23ab7:Skyrim.esm"
      ]
    },
    "spider": {
      "word": "frostbite spiders",
      "base": [
        "41fb4:Skyrim.esm",
        "23aaa:Skyrim.esm"
      ]
    },
    "ice-wolf": {
      "word": "ice wolves",
      "base": [
        "23abf:Skyrim.esm"
      ]
    },
    "timber-wolf": {
      "word": "wolves",
      "base": [
        "23abe:Skyrim.esm"
      ]
    },
    "bear": {
      "word": "bears",
      "boss": "a bear",
      "base": [
        "23a8a:Skyrim.esm"
      ]
    },
    "snow-bear": {
      "word": "snow bears",
      "boss": "a snow bear",
      "base": [
        "23a8c:Skyrim.esm"
      ]
    },
    "snow-sabre-cat": {
      "word": "snow sabre cats",
      "base": [
        "23ab6:Skyrim.esm"
      ]
    },
    "frost-troll": {
      "word": "frost trolls",
      "boss": "a frost troll",
      "base": [
        "23abb:Skyrim.esm"
      ]
    },
    "ice-wraith": {
      "word": "ice wraiths",
      "base": [
        "23ab3:Skyrim.esm"
      ]
    },
    "wisp": {
      "word": "wisps",
      "base": [
        "2c3c7:Skyrim.esm"
      ]
    },
    "wispmother": {
      "word": "a wispmother",
      "boss": "a wispmother",
      "base": [
        "23abd:Skyrim.esm"
      ]
    },
    "giant": {
      "word": "giants",
      "boss": "a giant",
      "base": [
        "30437:Skyrim.esm",
        "30438:Skyrim.esm"
      ]
    },
    "mammoth": {
      "word": "mammoths",
      "base": [
        "23ab4:Skyrim.esm"
      ]
    },
    "mudcrab": {
      "word": "mudcrabs",
      "base": [
        "e4010:Skyrim.esm",
        "e4011:Skyrim.esm"
      ]
    },
    "slaughterfish": {
      "word": "slaughterfish",
      "base": [
        "23ab8:Skyrim.esm"
      ],
      "swims": true
    },
    "horker": {
      "word": "horkers",
      "base": [
        "23ab1:Skyrim.esm"
      ]
    },
    "spriggan": {
      "word": "spriggans",
      "base": [
        "23ab9:Skyrim.esm"
      ]
    },
    "spriggan-matron": {
      "word": "spriggans",
      "boss": "a spriggan matron",
      "base": [
        "f3905:Skyrim.esm"
      ]
    }
  },
  "camps": [
    {
      "id": "hamvirs-rest",
      "name": "Hamvir's Rest",
      "hold": "Whiterun",
      "theme": "barrow",
      "at": [-18800, 21700, -6860],
      "reach": 2200,
      "chests": {"ee601:Skyrim.esm": "end"},
      "out": ["ee5fe:Skyrim.esm", "ee795:Skyrim.esm", "ee796:Skyrim.esm", "ee797:Skyrim.esm"],
      "wants": {"1": {"skeever": 3, "skeleton": 3}, "2": {"draugr": 5, "skeleton": 6, "boss": "draugr-overlord"}, "3": {"draugr": 8, "spider": 7, "boss": "draugr-overlord"}, "4": {"draugr": 9, "spider": 5, "necromancer": 5, "boss": "draugr-overlord"}},
      "seeds": [[-18399.4, 21582.9, -6878.0], [-18879.9, 21282.8, -6858.4], [-19257.8, 21672.5, -6872.0]],
      "bossAt": [-18660.0, 22127.3, -6847.6],
      "front": {"pos": [-18026.7, 12650.7, -7310.5], "rot": [0, 0, 356.2]},
      "spots": [
        {"key": "hamvirs-rest-draugr-overlord-boss-1", "kind": "draugr-overlord", "base": "ddd57:Skyrim.esm", "species": "draugr", "tiers": [2, 3, 4], "pos": [-18660.0, 22127.3, -6848.3], "boss": true},
        {"key": "hamvirs-rest-skeever-1", "kind": "skeever", "base": "23ab7:Skyrim.esm", "species": "skeever", "tiers": [1], "pos": [-18399.4, 21582.9, -6876.2]},
        {"key": "hamvirs-rest-skeever-2", "kind": "skeever", "base": "23ab7:Skyrim.esm", "species": "skeever", "tiers": [1], "pos": [-18879.9, 21282.8, -6863.3]},
        {"key": "hamvirs-rest-skeever-3", "kind": "skeever", "base": "23ab7:Skyrim.esm", "species": "skeever", "tiers": [1], "pos": [-19257.8, 21672.5, -6870.8]},
        {"key": "hamvirs-rest-skeleton-1", "kind": "skeleton", "base": "2d1de:Skyrim.esm", "species": "skeleton", "tiers": [1, 2], "pos": [-18704, 21892, -6858.6]},
        {"key": "hamvirs-rest-skeleton-2", "kind": "skeleton", "base": "2d1fc:Skyrim.esm", "species": "skeleton", "tiers": [1, 2], "pos": [-18896, 21892, -6859.7]},
        {"key": "hamvirs-rest-skeleton-3", "kind": "skeleton", "base": "2d1e0:Skyrim.esm", "species": "skeleton", "tiers": [1, 2], "pos": [-18512, 21796, -6876.1]},
        {"key": "hamvirs-rest-draugr-1", "kind": "draugr", "base": "5593b:Skyrim.esm", "species": "draugr", "tiers": [2, 3, 4], "pos": [-18399.4, 21582.9, -6876.2]},
        {"key": "hamvirs-rest-draugr-2", "kind": "draugr", "base": "1ff2a:Skyrim.esm", "species": "draugr", "tiers": [2, 3, 4], "pos": [-18879.9, 21282.8, -6863.3]},
        {"key": "hamvirs-rest-draugr-3", "kind": "draugr", "base": "387c7:Skyrim.esm", "species": "draugr", "tiers": [2, 3, 4], "pos": [-19257.8, 21672.5, -6870.8]},
        {"key": "hamvirs-rest-draugr-4", "kind": "draugr", "base": "1fe8b:Skyrim.esm", "species": "draugr", "tiers": [2, 3, 4], "pos": [-18608, 21508, -6876.7]},
        {"key": "hamvirs-rest-draugr-5", "kind": "draugr", "base": "22400:Skyrim.esm", "species": "draugr", "tiers": [2, 3, 4], "pos": [-19088, 21220, -6871.5]},
        {"key": "hamvirs-rest-skeleton-4", "kind": "skeleton", "base": "2d1fd:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [-18800, 21508, -6858.8]},
        {"key": "hamvirs-rest-skeleton-5", "kind": "skeleton", "base": "2d1de:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [-19280, 21892, -6836.3]},
        {"key": "hamvirs-rest-skeleton-6", "kind": "skeleton", "base": "2d1fc:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [-19088, 21508, -6872.3]},
        {"key": "hamvirs-rest-draugr-6", "kind": "draugr", "base": "38922:Skyrim.esm", "species": "draugr", "tiers": [3, 4], "pos": [-18896, 21700, -6875.1]},
        {"key": "hamvirs-rest-draugr-7", "kind": "draugr", "base": "5593b:Skyrim.esm", "species": "draugr", "tiers": [3, 4], "pos": [-18992, 21988, -6848.1]},
        {"key": "hamvirs-rest-draugr-8", "kind": "draugr", "base": "1ff2a:Skyrim.esm", "species": "draugr", "tiers": [3, 4], "pos": [-18704, 21892, -6858.6]},
        {"key": "hamvirs-rest-spider-1", "kind": "spider", "base": "41fb4:Skyrim.esm", "species": "spider", "tiers": [3, 4], "pos": [-18992, 21508, -6864.5]},
        {"key": "hamvirs-rest-spider-2", "kind": "spider", "base": "23aaa:Skyrim.esm", "species": "spider", "tiers": [3, 4], "pos": [-18800, 21508, -6858.8]},
        {"key": "hamvirs-rest-spider-3", "kind": "spider", "base": "41fb4:Skyrim.esm", "species": "spider", "tiers": [3, 4], "pos": [-19184, 21892, -6846.4]},
        {"key": "hamvirs-rest-spider-4", "kind": "spider", "base": "23aaa:Skyrim.esm", "species": "spider", "tiers": [3, 4], "pos": [-18512, 21796, -6876.1]},
        {"key": "hamvirs-rest-spider-5", "kind": "spider", "base": "41fb4:Skyrim.esm", "species": "spider", "tiers": [3, 4], "pos": [-19184, 21412, -6878.5]},
        {"key": "hamvirs-rest-spider-6", "kind": "spider", "base": "23aaa:Skyrim.esm", "species": "spider", "tiers": [3], "pos": [-18224, 21796, -6877.1]},
        {"key": "hamvirs-rest-spider-7", "kind": "spider", "base": "41fb4:Skyrim.esm", "species": "spider", "tiers": [3], "pos": [-18512, 21988, -6849.6]},
        {"key": "hamvirs-rest-draugr-9", "kind": "draugr", "base": "387c7:Skyrim.esm", "species": "draugr", "tiers": [4], "pos": [-19376, 21508, -6882.3]},
        {"key": "hamvirs-rest-necromancer-1", "kind": "necromancer", "base": "551b0:Skyrim.esm", "species": "breton", "tiers": [4], "pos": [-18224, 21796, -6877.1]},
        {"key": "hamvirs-rest-necromancer-2", "kind": "necromancer", "base": "551b8:Skyrim.esm", "species": "breton", "tiers": [4], "pos": [-18608, 21220, -6871.9]},
        {"key": "hamvirs-rest-necromancer-3", "kind": "necromancer", "base": "551b1:Skyrim.esm", "species": "breton", "tiers": [4], "pos": [-19376, 21220, -6872.7]},
        {"key": "hamvirs-rest-necromancer-4", "kind": "necromancer", "base": "551bb:Skyrim.esm", "species": "darkelf", "tiers": [4], "pos": [-18416, 21220, -6877.6]},
        {"key": "hamvirs-rest-necromancer-5", "kind": "necromancer", "base": "551b0:Skyrim.esm", "species": "breton", "tiers": [4], "pos": [-18512, 21988, -6849.6]}
      ]
    },
    {
      "id": "kjenstag-ruins",
      "name": "Kjenstag Ruins",
      "hold": "Hjaalmarch",
      "theme": "barrow",
      "at": [-18316, 72100, -13089],
      "reach": 2200,
      "chests": {"10f13e:Skyrim.esm": "end"},
      "out": [],
      "wants": {"2": {"draugr": 5, "skeleton": 6, "boss": "draugr-overlord"}},
      "seeds": [],
      "bossBy": [-18486.4, 71788.4, -13088.8],
      "front": {"pos": [-18154.7, 81237.3, -13965.8], "rot": [0, 0, 181.5]},
      "spots": [
        {"key": "kjenstag-ruins-draugr-overlord-boss-1", "kind": "draugr-overlord", "base": "ddd57:Skyrim.esm", "species": "draugr", "tiers": [2], "pos": [-18412, 71716, -13096.0], "boss": true},
        {"key": "kjenstag-ruins-draugr-1", "kind": "draugr", "base": "5593b:Skyrim.esm", "species": "draugr", "tiers": [2], "pos": [-18220, 72292, -13097.7]},
        {"key": "kjenstag-ruins-draugr-2", "kind": "draugr", "base": "1ff2a:Skyrim.esm", "species": "draugr", "tiers": [2], "pos": [-18604, 72004, -13096.0]},
        {"key": "kjenstag-ruins-draugr-3", "kind": "draugr", "base": "387c7:Skyrim.esm", "species": "draugr", "tiers": [2], "pos": [-18412, 72196, -13095.0]},
        {"key": "kjenstag-ruins-draugr-4", "kind": "draugr", "base": "1fe8b:Skyrim.esm", "species": "draugr", "tiers": [2], "pos": [-18508, 72388, -13094.2]},
        {"key": "kjenstag-ruins-draugr-5", "kind": "draugr", "base": "22400:Skyrim.esm", "species": "draugr", "tiers": [2], "pos": [-18028, 72004, -13094.6]},
        {"key": "kjenstag-ruins-skeleton-1", "kind": "skeleton", "base": "2d1de:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [-17836, 72292, -13096.1]},
        {"key": "kjenstag-ruins-skeleton-2", "kind": "skeleton", "base": "2d1fc:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [-18124, 72484, -13098.3]},
        {"key": "kjenstag-ruins-skeleton-3", "kind": "skeleton", "base": "2d1e0:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [-18412, 72676, -13091.5]},
        {"key": "kjenstag-ruins-skeleton-4", "kind": "skeleton", "base": "2d1fd:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [-18316, 72484, -13100.2]},
        {"key": "kjenstag-ruins-skeleton-5", "kind": "skeleton", "base": "2d1de:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [-18316, 71524, -13096.0]},
        {"key": "kjenstag-ruins-skeleton-6", "kind": "skeleton", "base": "2d1fc:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [-17836, 72100, -13095.5]}
      ]
    },
    {
      "id": "robbers-gorge",
      "name": "Robber's Gorge",
      "hold": "Hjaalmarch",
      "theme": "bandit",
      "at": [-80300, 46600, -11900],
      "reach": 2200,
      "chests": {"78aa5:Skyrim.esm": "end"},
      "out": ["78af7:Skyrim.esm", "78af8:Skyrim.esm", "78b01:Skyrim.esm", "78b02:Skyrim.esm", "e1352:Skyrim.esm", "ee52c:Skyrim.esm"],
      "wants": {"1": {"bandit": 6}, "2": {"bandit": 11, "boss": "bandit-chief"}, "3": {"bandit": 15, "boss": "bandit-chief"}},
      "seeds": [[-80440.7, 46139.6, -11939.8], [-79957.9, 46477.4, -11647.1], [-80308.9, 48745.8, -12109.5], [-81409.9, 46571.2, -11966.3], [-81964.2, 47127.2, -12252.4]],
      "bossAt": [-79065.2, 45424.6, -11752.6],
      "front": {"pos": [-90517.3, 48640.0, -12318.7], "rot": [0, 0, 105.7]},
      "spots": [
        {"key": "robbers-gorge-bandit-chief-boss-1", "kind": "bandit-chief", "base": "3dee2:Skyrim.esm", "species": "redguard", "tiers": [2, 3], "pos": [-79065.2, 45424.6, -11755.4], "boss": true},
        {"key": "robbers-gorge-bandit-1", "kind": "bandit", "base": "39cff:Skyrim.esm", "species": "imperial", "tiers": [1, 2, 3], "pos": [-80440.7, 46139.6, -11939.8]},
        {"key": "robbers-gorge-bandit-2", "kind": "bandit", "base": "37bfe:Skyrim.esm", "species": "imperial", "tiers": [1, 2, 3], "pos": [-79957.9, 46477.4, -11647.1]},
        {"key": "robbers-gorge-bandit-3", "kind": "bandit", "base": "3de6f:Skyrim.esm", "species": "nord", "tiers": [1, 2, 3], "pos": [-80308.9, 48745.8, -12109.5]},
        {"key": "robbers-gorge-bandit-4", "kind": "bandit", "base": "39d03:Skyrim.esm", "species": "orc", "tiers": [1, 2, 3], "pos": [-81409.9, 46571.2, -11966.3]},
        {"key": "robbers-gorge-bandit-5", "kind": "bandit", "base": "37c02:Skyrim.esm", "species": "imperial", "tiers": [1, 2, 3], "pos": [-81964.2, 47127.2, -12254.8]},
        {"key": "robbers-gorge-bandit-6", "kind": "bandit", "base": "1bcd8:Skyrim.esm", "species": "nord", "tiers": [1, 2, 3], "pos": [-80204, 46600, -11894.9]},
        {"key": "robbers-gorge-bandit-7", "kind": "bandit", "base": "3de70:Skyrim.esm", "species": "orc", "tiers": [2, 3], "pos": [-80684, 46408, -12422.0]},
        {"key": "robbers-gorge-bandit-8", "kind": "bandit", "base": "39d33:Skyrim.esm", "species": "breton", "tiers": [2, 3], "pos": [-80684, 46696, -12433.0]},
        {"key": "robbers-gorge-bandit-9", "kind": "bandit", "base": "39cff:Skyrim.esm", "species": "imperial", "tiers": [2, 3], "pos": [-80876, 46792, -12436.4]},
        {"key": "robbers-gorge-bandit-10", "kind": "bandit", "base": "37bfe:Skyrim.esm", "species": "imperial", "tiers": [2, 3], "pos": [-80780, 46984, -12428.8]},
        {"key": "robbers-gorge-bandit-11", "kind": "bandit", "base": "3de6f:Skyrim.esm", "species": "nord", "tiers": [2, 3], "pos": [-80300, 46792, -11886.8]},
        {"key": "robbers-gorge-bandit-12", "kind": "bandit", "base": "39d03:Skyrim.esm", "species": "orc", "tiers": [3], "pos": [-80780, 47272, -12435.6]},
        {"key": "robbers-gorge-bandit-13", "kind": "bandit", "base": "37c02:Skyrim.esm", "species": "imperial", "tiers": [3], "pos": [-80972, 46600, -12422.5]},
        {"key": "robbers-gorge-bandit-14", "kind": "bandit", "base": "1bcd8:Skyrim.esm", "species": "nord", "tiers": [3], "pos": [-80876, 46312, -12425.4]},
        {"key": "robbers-gorge-bandit-15", "kind": "bandit", "base": "3de70:Skyrim.esm", "species": "orc", "tiers": [3], "pos": [-80108, 47080, -11814.6]}
      ]
    },
    {
      "id": "eldersblood-peak",
      "name": "Eldersblood Peak",
      "hold": "Hjaalmarch",
      "theme": "den",
      "at": [-41300, 35300, 2580],
      "reach": 2200,
      "chests": {"c791e:Skyrim.esm": "end"},
      "out": ["64819:Skyrim.esm", "6481a:Skyrim.esm", "6481b:Skyrim.esm", "6481c:Skyrim.esm"],
      "wants": {"2": {"skeleton": 7, "ice-wolf": 4, "boss": "draugr-overlord"}, "3": {"spider": 6, "frost-troll": 4, "ice-wolf": 5, "boss": "frost-troll"}},
      "seeds": [],
      "bossBy": [-42106.6, 35160.9, 2587.7],
      "front": {"pos": [-32061.8, 34183.8, -2163.2], "rot": [0, 0, 276.5]},
      "spots": [
        {"key": "eldersblood-peak-draugr-overlord-boss-1", "kind": "draugr-overlord", "base": "ddd57:Skyrim.esm", "species": "draugr", "tiers": [2], "pos": [-41876, 35300, 2653.4], "boss": true},
        {"key": "eldersblood-peak-frost-troll-boss-1", "kind": "frost-troll", "base": "23abb:Skyrim.esm", "species": "troll", "tiers": [3], "pos": [-41876, 35300, 2653.4], "boss": true},
        {"key": "eldersblood-peak-skeleton-1", "kind": "skeleton", "base": "2d1de:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [-41300, 35300, 2638.6]},
        {"key": "eldersblood-peak-skeleton-2", "kind": "skeleton", "base": "2d1fc:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [-41492, 35300, 2653.4]},
        {"key": "eldersblood-peak-skeleton-3", "kind": "skeleton", "base": "2d1e0:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [-41012, 35108, 2606.8]},
        {"key": "eldersblood-peak-skeleton-4", "kind": "skeleton", "base": "2d1fd:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [-41204, 35492, 2522.8]},
        {"key": "eldersblood-peak-skeleton-5", "kind": "skeleton", "base": "2d1de:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [-41492, 35012, 2655.2]},
        {"key": "eldersblood-peak-skeleton-6", "kind": "skeleton", "base": "2d1fc:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [-40820, 35684, 2498.5]},
        {"key": "eldersblood-peak-skeleton-7", "kind": "skeleton", "base": "2d1e0:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [-41012, 35396, 2492.6]},
        {"key": "eldersblood-peak-ice-wolf-1", "kind": "ice-wolf", "base": "23abf:Skyrim.esm", "species": "wolf", "tiers": [2, 3], "pos": [-41588, 35588, 2521.9]},
        {"key": "eldersblood-peak-ice-wolf-2", "kind": "ice-wolf", "base": "23abf:Skyrim.esm", "species": "wolf", "tiers": [2, 3], "pos": [-41012, 35684, 2502.5]},
        {"key": "eldersblood-peak-ice-wolf-3", "kind": "ice-wolf", "base": "23abf:Skyrim.esm", "species": "wolf", "tiers": [2, 3], "pos": [-41684, 35300, 2653.4]},
        {"key": "eldersblood-peak-ice-wolf-4", "kind": "ice-wolf", "base": "23abf:Skyrim.esm", "species": "wolf", "tiers": [2, 3], "pos": [-41300, 35684, 2508.0]},
        {"key": "eldersblood-peak-spider-1", "kind": "spider", "base": "41fb4:Skyrim.esm", "species": "spider", "tiers": [3], "pos": [-41396, 35492, 2525.9]},
        {"key": "eldersblood-peak-spider-2", "kind": "spider", "base": "23aaa:Skyrim.esm", "species": "spider", "tiers": [3], "pos": [-41108, 35492, 2511.0]},
        {"key": "eldersblood-peak-spider-3", "kind": "spider", "base": "41fb4:Skyrim.esm", "species": "spider", "tiers": [3], "pos": [-41492, 35204, 2653.4]},
        {"key": "eldersblood-peak-spider-4", "kind": "spider", "base": "23aaa:Skyrim.esm", "species": "spider", "tiers": [3], "pos": [-41012, 35300, 2512.8]},
        {"key": "eldersblood-peak-spider-5", "kind": "spider", "base": "41fb4:Skyrim.esm", "species": "spider", "tiers": [3], "pos": [-41588, 35876, 2496.2]},
        {"key": "eldersblood-peak-spider-6", "kind": "spider", "base": "23aaa:Skyrim.esm", "species": "spider", "tiers": [3], "pos": [-41300, 35300, 2638.6]},
        {"key": "eldersblood-peak-frost-troll-1", "kind": "frost-troll", "base": "23abb:Skyrim.esm", "species": "troll", "tiers": [3], "pos": [-41684, 35012, 2661.5]},
        {"key": "eldersblood-peak-frost-troll-2", "kind": "frost-troll", "base": "23abb:Skyrim.esm", "species": "troll", "tiers": [3], "pos": [-41588, 34820, 2656.3]},
        {"key": "eldersblood-peak-frost-troll-3", "kind": "frost-troll", "base": "23abb:Skyrim.esm", "species": "troll", "tiers": [3], "pos": [-41012, 35108, 2606.8]},
        {"key": "eldersblood-peak-frost-troll-4", "kind": "frost-troll", "base": "23abb:Skyrim.esm", "species": "troll", "tiers": [3], "pos": [-41396, 35876, 2493.9]},
        {"key": "eldersblood-peak-ice-wolf-5", "kind": "ice-wolf", "base": "23abf:Skyrim.esm", "species": "wolf", "tiers": [3], "pos": [-40916, 35492, 2493.0]}
      ]
    },
    {
      "id": "skyborn-altar",
      "name": "Skyborn Altar",
      "hold": "Hjaalmarch",
      "theme": "den",
      "at": [-5100, 48100, 360],
      "reach": 2200,
      "chests": {"5fa40:Skyrim.esm": "end", "8adf6:Skyrim.esm": "chest"},
      "out": ["e4072:Skyrim.esm", "e407b:Skyrim.esm", "e407c:Skyrim.esm", "e407d:Skyrim.esm"],
      "wants": {"1": {"ice-wraith": 3, "wisp": 2, "boss": "wispmother"}, "2": {"ice-wraith": 6, "wisp": 5, "boss": "wispmother"}, "3": {"ice-wraith": 8, "wisp": 7, "boss": "wispmother"}, "4": {"ice-wraith": 10, "wisp": 9, "boss": "wispmother"}},
      "seeds": [[-5324.0, 48238.9, 344.0], [-5838.9, 47094.2, 361.7], [-4120.7, 47920.3, 629.0]],
      "bossAt": [-4981.5, 48096.3, 331.3],
      "front": {"pos": [-8234.7, 38379.3, -2965.6], "rot": [0, 0, 18.5]},
      "spots": [
        {"key": "skyborn-altar-wispmother-boss-1", "kind": "wispmother", "base": "23abd:Skyrim.esm", "species": "wisp", "tiers": [1, 2, 3, 4], "pos": [-4981.5, 48096.3, 359.0], "boss": true},
        {"key": "skyborn-altar-ice-wraith-1", "kind": "ice-wraith", "base": "23ab3:Skyrim.esm", "species": "icewraith", "tiers": [1, 2, 3, 4], "pos": [-5324.0, 48238.9, 375.6]},
        {"key": "skyborn-altar-ice-wraith-2", "kind": "ice-wraith", "base": "23ab3:Skyrim.esm", "species": "icewraith", "tiers": [1, 2, 3, 4], "pos": [-5838.9, 47094.2, 361.7]},
        {"key": "skyborn-altar-ice-wraith-3", "kind": "ice-wraith", "base": "23ab3:Skyrim.esm", "species": "icewraith", "tiers": [1, 2, 3, 4], "pos": [-4120.7, 47920.3, 629.0]},
        {"key": "skyborn-altar-wisp-1", "kind": "wisp", "base": "2c3c7:Skyrim.esm", "species": "witchlight", "tiers": [1, 2, 3, 4], "pos": [-5100, 48292, 368.6]},
        {"key": "skyborn-altar-wisp-2", "kind": "wisp", "base": "2c3c7:Skyrim.esm", "species": "witchlight", "tiers": [1, 2, 3, 4], "pos": [-5292, 48004, 355.8]},
        {"key": "skyborn-altar-ice-wraith-4", "kind": "ice-wraith", "base": "23ab3:Skyrim.esm", "species": "icewraith", "tiers": [2, 3, 4], "pos": [-5292, 48580, 350.8]},
        {"key": "skyborn-altar-ice-wraith-5", "kind": "ice-wraith", "base": "23ab3:Skyrim.esm", "species": "icewraith", "tiers": [2, 3, 4], "pos": [-5484, 48004, 346.1]},
        {"key": "skyborn-altar-ice-wraith-6", "kind": "ice-wraith", "base": "23ab3:Skyrim.esm", "species": "icewraith", "tiers": [2, 3, 4], "pos": [-4812, 48004, 363.5]},
        {"key": "skyborn-altar-wisp-3", "kind": "wisp", "base": "2c3c7:Skyrim.esm", "species": "witchlight", "tiers": [2, 3, 4], "pos": [-5676, 48100, 344.7]},
        {"key": "skyborn-altar-wisp-4", "kind": "wisp", "base": "2c3c7:Skyrim.esm", "species": "witchlight", "tiers": [2, 3, 4], "pos": [-5004, 48484, 373.9]},
        {"key": "skyborn-altar-wisp-5", "kind": "wisp", "base": "2c3c7:Skyrim.esm", "species": "witchlight", "tiers": [2, 3, 4], "pos": [-5388, 47716, 351.1]},
        {"key": "skyborn-altar-ice-wraith-7", "kind": "ice-wraith", "base": "23ab3:Skyrim.esm", "species": "icewraith", "tiers": [3, 4], "pos": [-5004, 48772, 353.1]},
        {"key": "skyborn-altar-ice-wraith-8", "kind": "ice-wraith", "base": "23ab3:Skyrim.esm", "species": "icewraith", "tiers": [3, 4], "pos": [-5580, 48292, 371.9]},
        {"key": "skyborn-altar-wisp-6", "kind": "wisp", "base": "2c3c7:Skyrim.esm", "species": "witchlight", "tiers": [3, 4], "pos": [-5484, 48580, 356.6]},
        {"key": "skyborn-altar-wisp-7", "kind": "wisp", "base": "2c3c7:Skyrim.esm", "species": "witchlight", "tiers": [3, 4], "pos": [-5676, 47908, 343.8]},
        {"key": "skyborn-altar-ice-wraith-9", "kind": "ice-wraith", "base": "23ab3:Skyrim.esm", "species": "icewraith", "tiers": [4], "pos": [-5484, 47524, 354.0]},
        {"key": "skyborn-altar-ice-wraith-10", "kind": "ice-wraith", "base": "23ab3:Skyrim.esm", "species": "icewraith", "tiers": [4], "pos": [-5676, 47620, 355.4]},
        {"key": "skyborn-altar-wisp-8", "kind": "wisp", "base": "2c3c7:Skyrim.esm", "species": "witchlight", "tiers": [4], "pos": [-5580, 48868, 349.4]},
        {"key": "skyborn-altar-wisp-9", "kind": "wisp", "base": "2c3c7:Skyrim.esm", "species": "witchlight", "tiers": [4], "pos": [-5676, 48676, 347.0]}
      ]
    },
    {
      "id": "riverside-bandit-camp",
      "name": "Riverside Bandit Camp",
      "hold": "Hjaalmarch",
      "theme": "bandit",
      "at": [-88370, 82980, -13564],
      "reach": 2200,
      "chests": {"10eb0c:Skyrim.esm": "end"},
      "out": ["10eb0a:Skyrim.esm", "10eb0b:Skyrim.esm"],
      "wants": {"2": {"bandit": 11, "boss": "bandit-chief"}},
      "seeds": [[-88433.8, 83020.0, -13561.2], [-88305.2, 82946.5, -13567.1]],
      "bossBy": [-88250.1, 82775.6, -13581.9],
      "front": {"pos": [-79270.0, 84594.1, -13863.1], "rot": [0, 0, 259.2]},
      "spots": [
        {"key": "riverside-bandit-camp-bandit-chief-boss-1", "kind": "bandit-chief", "base": "3dee2:Skyrim.esm", "species": "redguard", "tiers": [2], "pos": [-88274, 82884, -13577.9], "boss": true},
        {"key": "riverside-bandit-camp-bandit-1", "kind": "bandit", "base": "39cff:Skyrim.esm", "species": "imperial", "tiers": [2], "pos": [-88433.8, 83020.0, -13568.3]},
        {"key": "riverside-bandit-camp-bandit-2", "kind": "bandit", "base": "37bfe:Skyrim.esm", "species": "imperial", "tiers": [2], "pos": [-88178, 83172, -13643.5]},
        {"key": "riverside-bandit-camp-bandit-3", "kind": "bandit", "base": "3de6f:Skyrim.esm", "species": "nord", "tiers": [2], "pos": [-88466, 83364, -13636.9]},
        {"key": "riverside-bandit-camp-bandit-4", "kind": "bandit", "base": "39d03:Skyrim.esm", "species": "orc", "tiers": [2], "pos": [-88274, 83460, -13691.6]},
        {"key": "riverside-bandit-camp-bandit-5", "kind": "bandit", "base": "37c02:Skyrim.esm", "species": "imperial", "tiers": [2], "pos": [-88370, 82596, -13254.8]},
        {"key": "riverside-bandit-camp-bandit-6", "kind": "bandit", "base": "1bcd8:Skyrim.esm", "species": "nord", "tiers": [2], "pos": [-88562, 83172, -13580.6]},
        {"key": "riverside-bandit-camp-bandit-7", "kind": "bandit", "base": "3de70:Skyrim.esm", "species": "orc", "tiers": [2], "pos": [-88178, 82692, -13238.7]},
        {"key": "riverside-bandit-camp-bandit-8", "kind": "bandit", "base": "39d33:Skyrim.esm", "species": "breton", "tiers": [2], "pos": [-87986, 83172, -13673.5]},
        {"key": "riverside-bandit-camp-bandit-9", "kind": "bandit", "base": "39cff:Skyrim.esm", "species": "imperial", "tiers": [2], "pos": [-88274, 82404, -13260.5]},
        {"key": "riverside-bandit-camp-bandit-10", "kind": "bandit", "base": "37bfe:Skyrim.esm", "species": "imperial", "tiers": [2], "pos": [-88082, 83460, -13727.0]},
        {"key": "riverside-bandit-camp-bandit-11", "kind": "bandit", "base": "3de6f:Skyrim.esm", "species": "nord", "tiers": [2], "pos": [-87890, 83364, -13719.5]}
      ]
    },
    {
      "id": "talking-stone-camp",
      "name": "Talking Stone Camp",
      "hold": "Hjaalmarch",
      "theme": "den",
      "at": [-70776, 22400, -5900],
      "reach": 4600,
      "chests": {"b5f6e:Skyrim.esm": "end", "c4e5a:Skyrim.esm": "chest"},
      "out": ["365ab:Skyrim.esm", "4bb23:Skyrim.esm", "4bb24:Skyrim.esm", "4bb31:Skyrim.esm"],
      "wants": {"2": {"giant": 1, "mammoth": 3, "boss": "giant"}, "3": {"giant": 2, "mammoth": 4, "boss": "giant"}},
      "seeds": [[-67199.7, 23631.9, -6672.0], [-68364.0, 24221.9, -6655.6], [-66479.6, 23548.3, -6718.5]],
      "bossAt": [-72285.0, 22582.1, -5332.4],
      "front": {"pos": [-71530.7, 13525.3, -5115.4], "rot": [0, 0, 355.2]},
      "spots": [
        {"key": "talking-stone-camp-giant-boss-1", "kind": "giant", "base": "30437:Skyrim.esm", "species": "giant", "tiers": [2, 3], "pos": [-72285.0, 22582.1, -5317.9], "boss": true},
        {"key": "talking-stone-camp-giant-1", "kind": "giant", "base": "30437:Skyrim.esm", "species": "giant", "tiers": [2, 3], "pos": [-67199.7, 23631.9, -6662.0]},
        {"key": "talking-stone-camp-mammoth-1", "kind": "mammoth", "base": "23ab4:Skyrim.esm", "species": "mammoth", "tiers": [2, 3], "pos": [-68364.0, 24221.9, -6655.6]},
        {"key": "talking-stone-camp-mammoth-2", "kind": "mammoth", "base": "23ab4:Skyrim.esm", "species": "mammoth", "tiers": [2, 3], "pos": [-66479.6, 23548.3, -6705.4]},
        {"key": "talking-stone-camp-mammoth-3", "kind": "mammoth", "base": "23ab4:Skyrim.esm", "species": "mammoth", "tiers": [2, 3], "pos": [-70872, 22112, -5491.9]},
        {"key": "talking-stone-camp-giant-2", "kind": "giant", "base": "30438:Skyrim.esm", "species": "giant", "tiers": [3], "pos": [-70776, 22496, -5482.1]},
        {"key": "talking-stone-camp-mammoth-4", "kind": "mammoth", "base": "23ab4:Skyrim.esm", "species": "mammoth", "tiers": [3], "pos": [-70968, 22304, -5471.2]}
      ]
    },
    {
      "id": "yorgrim-overlook",
      "name": "Yorgrim Overlook",
      "hold": "the Pale",
      "theme": "barrow",
      "at": [94400, 53300, -3546],
      "reach": 2200,
      "chests": {"c332e:Skyrim.esm": "end"},
      "out": ["9db20:Skyrim.esm", "9db29:Skyrim.esm"],
      "wants": {"1": {"skeleton": 6}, "2": {"skeleton": 11, "boss": "draugr-overlord"}},
      "seeds": [[94843.0, 53404.5, -3545.9], [93926.3, 53420.7, -3545.9]],
      "bossBy": [94424.8, 53799.3, -3546.2],
      "front": {"pos": [85354.7, 49856.0, -6526.7], "rot": [0, 0, 68.1]},
      "spots": [
        {"key": "yorgrim-overlook-draugr-overlord-boss-1", "kind": "draugr-overlord", "base": "ddd57:Skyrim.esm", "species": "draugr", "tiers": [2], "pos": [94400, 53492, -3535.9], "boss": true},
        {"key": "yorgrim-overlook-skeleton-1", "kind": "skeleton", "base": "2d1de:Skyrim.esm", "species": "skeleton", "tiers": [1, 2], "pos": [94843.0, 53404.5, -3486.9]},
        {"key": "yorgrim-overlook-skeleton-2", "kind": "skeleton", "base": "2d1fc:Skyrim.esm", "species": "skeleton", "tiers": [1, 2], "pos": [93926.3, 53420.7, -3544.2]},
        {"key": "yorgrim-overlook-skeleton-3", "kind": "skeleton", "base": "2d1e0:Skyrim.esm", "species": "skeleton", "tiers": [1, 2], "pos": [94496, 53300, -3537.9]},
        {"key": "yorgrim-overlook-skeleton-4", "kind": "skeleton", "base": "2d1fd:Skyrim.esm", "species": "skeleton", "tiers": [1, 2], "pos": [94592, 53012, -3554.0]},
        {"key": "yorgrim-overlook-skeleton-5", "kind": "skeleton", "base": "2d1de:Skyrim.esm", "species": "skeleton", "tiers": [1, 2], "pos": [94208, 53108, -3542.8]},
        {"key": "yorgrim-overlook-skeleton-6", "kind": "skeleton", "base": "2d1fc:Skyrim.esm", "species": "skeleton", "tiers": [1, 2], "pos": [94208, 52628, -3620.5]},
        {"key": "yorgrim-overlook-skeleton-7", "kind": "skeleton", "base": "2d1e0:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [94304, 53300, -3537.2]},
        {"key": "yorgrim-overlook-skeleton-8", "kind": "skeleton", "base": "2d1fd:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [94112, 53300, -3539.7]},
        {"key": "yorgrim-overlook-skeleton-9", "kind": "skeleton", "base": "2d1de:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [94208, 52820, -3602.5]},
        {"key": "yorgrim-overlook-skeleton-10", "kind": "skeleton", "base": "2d1fc:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [94016, 52724, -3611.4]},
        {"key": "yorgrim-overlook-skeleton-11", "kind": "skeleton", "base": "2d1e0:Skyrim.esm", "species": "skeleton", "tiers": [2], "pos": [94688, 53300, -3542.7]}
      ]
    },
    {
      "id": "stonehill-bluff",
      "name": "Stonehill Bluff",
      "hold": "the Pale",
      "theme": "den",
      "at": [17300, 43900, -1700],
      "reach": 3300,
      "chests": {"88ff1:Skyrim.esm": "end", "88ff0:Skyrim.esm": "chest"},
      "out": ["45d5d:Skyrim.esm", "88ff2:Skyrim.esm"],
      "wants": {"3": {"giant": 3, "boss": "giant"}},
      "seeds": [[18170.3, 40812.0, -2583.1]],
      "bossAt": [17726.0, 44454.3, -1659.9],
      "front": {"pos": [18410.7, 32234.7, -2501.3], "rot": [0, 0, 356.8]},
      "spots": [
        {"key": "stonehill-bluff-giant-boss-1", "kind": "giant", "base": "30437:Skyrim.esm", "species": "giant", "tiers": [3], "pos": [17726.0, 44454.3, -1652.4], "boss": true},
        {"key": "stonehill-bluff-giant-1", "kind": "giant", "base": "30437:Skyrim.esm", "species": "giant", "tiers": [3], "pos": [18170.3, 40812.0, -2587.2]},
        {"key": "stonehill-bluff-giant-2", "kind": "giant", "base": "30438:Skyrim.esm", "species": "giant", "tiers": [3], "pos": [17300, 43900, -1673.7]},
        {"key": "stonehill-bluff-giant-3", "kind": "giant", "base": "30437:Skyrim.esm", "species": "giant", "tiers": [3], "pos": [17492, 43804, -1682.0]}
      ]
    },
    {
      "id": "red-road-pass",
      "name": "Red Road Pass",
      "hold": "the Pale",
      "theme": "bandit",
      "at": [21305, 80094, -10229],
      "reach": 2200,
      "chests": {"79b1e:Skyrim.esm": "end"},
      "out": ["458bd:Skyrim.esm", "458e9:Skyrim.esm"],
      "wants": {"1": {"bandit": 6}, "2": {"bandit": 11, "boss": "bandit-chief"}},
      "seeds": [[21304.6, 80094.3, -10229.1], [21158.7, 81366.6, -10293.6]],
      "bossBy": [20659.1, 79721.0, -10283.5],
      "front": {"pos": [12043.3, 81976.4, -10538.4], "rot": [0, 0, 103.0]},
      "spots": [
        {"key": "red-road-pass-bandit-chief-boss-1", "kind": "bandit-chief", "base": "3dee2:Skyrim.esm", "species": "redguard", "tiers": [2], "pos": [20633, 79998, -10292.0], "boss": true},
        {"key": "red-road-pass-bandit-1", "kind": "bandit", "base": "39cff:Skyrim.esm", "species": "imperial", "tiers": [1, 2], "pos": [21304.6, 80094.3, -10236.3]},
        {"key": "red-road-pass-bandit-2", "kind": "bandit", "base": "37bfe:Skyrim.esm", "species": "imperial", "tiers": [1, 2], "pos": [21158.7, 81366.6, -10270.4]},
        {"key": "red-road-pass-bandit-3", "kind": "bandit", "base": "3de6f:Skyrim.esm", "species": "nord", "tiers": [1, 2], "pos": [21305, 80286, -10236.8]},
        {"key": "red-road-pass-bandit-4", "kind": "bandit", "base": "39d03:Skyrim.esm", "species": "orc", "tiers": [1, 2], "pos": [21017, 80094, -10260.3]},
        {"key": "red-road-pass-bandit-5", "kind": "bandit", "base": "37c02:Skyrim.esm", "species": "imperial", "tiers": [1, 2], "pos": [21017, 80286, -10256.4]},
        {"key": "red-road-pass-bandit-6", "kind": "bandit", "base": "1bcd8:Skyrim.esm", "species": "nord", "tiers": [1, 2], "pos": [21017, 79806, -10256.4]},
        {"key": "red-road-pass-bandit-7", "kind": "bandit", "base": "3de70:Skyrim.esm", "species": "orc", "tiers": [2], "pos": [21497, 80190, -10226.9]},
        {"key": "red-road-pass-bandit-8", "kind": "bandit", "base": "39d33:Skyrim.esm", "species": "breton", "tiers": [2], "pos": [21497, 80382, -10230.2]},
        {"key": "red-road-pass-bandit-9", "kind": "bandit", "base": "39cff:Skyrim.esm", "species": "imperial", "tiers": [2], "pos": [20825, 80094, -10274.7]},
        {"key": "red-road-pass-bandit-10", "kind": "bandit", "base": "37bfe:Skyrim.esm", "species": "imperial", "tiers": [2], "pos": [21113, 80478, -10244.9]},
        {"key": "red-road-pass-bandit-11", "kind": "bandit", "base": "3de6f:Skyrim.esm", "species": "nord", "tiers": [2], "pos": [21977, 79902, -10195.7]}
      ]
    },
    {
      "id": "windward-ruins",
      "name": "Windward Ruins",
      "hold": "the Pale",
      "theme": "bandit",
      "at": [19350, 93300, -11843],
      "reach": 2200,
      "chests": {"6cf9d:Skyrim.esm": "end"},
      "out": ["6cf9f:Skyrim.esm", "6cfa0:Skyrim.esm"],
      "wants": {"1": {"bandit": 6}, "2": {"bandit": 11, "boss": "bandit-chief"}},
      "seeds": [[19228.9, 93563.0, -11843.0], [19462.7, 93712.9, -11843.0]],
      "bossBy": [19247.3, 93811.0, -11847.8],
      "front": {"pos": [19328.6, 102485.3, -12901.3], "rot": [0, 0, 180.5]},
      "spots": [
        {"key": "windward-ruins-bandit-chief-boss-1", "kind": "bandit-chief", "base": "3dee2:Skyrim.esm", "species": "redguard", "tiers": [2], "pos": [19254, 93876, -11722.2], "boss": true},
        {"key": "windward-ruins-bandit-1", "kind": "bandit", "base": "39cff:Skyrim.esm", "species": "imperial", "tiers": [1, 2], "pos": [19228.9, 93563.0, -11848.9]},
        {"key": "windward-ruins-bandit-2", "kind": "bandit", "base": "37bfe:Skyrim.esm", "species": "imperial", "tiers": [1, 2], "pos": [19462.7, 93712.9, -11845.8]},
        {"key": "windward-ruins-bandit-3", "kind": "bandit", "base": "3de6f:Skyrim.esm", "species": "nord", "tiers": [1, 2], "pos": [19542, 93492, -11524.2]},
        {"key": "windward-ruins-bandit-4", "kind": "bandit", "base": "39d03:Skyrim.esm", "species": "orc", "tiers": [1, 2], "pos": [19542, 93012, -11815.0]},
        {"key": "windward-ruins-bandit-5", "kind": "bandit", "base": "37c02:Skyrim.esm", "species": "imperial", "tiers": [1, 2], "pos": [19254, 93108, -11792.4]},
        {"key": "windward-ruins-bandit-6", "kind": "bandit", "base": "1bcd8:Skyrim.esm", "species": "nord", "tiers": [1, 2], "pos": [19734, 93492, -11543.4]},
        {"key": "windward-ruins-bandit-7", "kind": "bandit", "base": "3de70:Skyrim.esm", "species": "orc", "tiers": [2], "pos": [19446, 93300, -11851.5]},
        {"key": "windward-ruins-bandit-8", "kind": "bandit", "base": "39d33:Skyrim.esm", "species": "breton", "tiers": [2], "pos": [19638, 93684, -11612.0]},
        {"key": "windward-ruins-bandit-9", "kind": "bandit", "base": "39cff:Skyrim.esm", "species": "imperial", "tiers": [2], "pos": [19350, 93492, -11527.4]},
        {"key": "windward-ruins-bandit-10", "kind": "bandit", "base": "37bfe:Skyrim.esm", "species": "imperial", "tiers": [2], "pos": [18966, 93588, -11647.1]},
        {"key": "windward-ruins-bandit-11", "kind": "bandit", "base": "3de6f:Skyrim.esm", "species": "nord", "tiers": [2], "pos": [19638, 93204, -11841.5]}
      ]
    },
    {
      "id": "helas-folly",
      "name": "Hela's Folly",
      "hold": "the Pale",
      "theme": "den",
      "at": [51458, 122100, -13911],
      "reach": 4400,
      "chests": {"54375:Skyrim.esm": "end", "5435d:Skyrim.esm": "chest"},
      "out": [],
      "wants": {"1": {"mudcrab": 5, "argonian-bandit": 1}, "2": {"slaughterfish": 5, "bandit": 1, "boss": "bandit-chief"}, "3": {"slaughterfish": 6, "bandit": 1, "horker": 6, "boss": "bandit-chief"}, "4": {"slaughterfish": 8, "bandit": 1, "horker": 9, "boss": "bandit-chief"}},
      "seeds": [],
      "bossBy": [51458.4, 121957.9, -13911.4],
      "front": {"pos": [60458.7, 122112.0, -13942.2], "rot": [0, 0, 269.9]},
      "spots": [
        {"key": "helas-folly-bandit-chief-boss-1", "kind": "bandit-chief", "base": "3dee2:Skyrim.esm", "species": "redguard", "tiers": [2, 3, 4], "pos": [51458, 122100, -13903.1], "boss": true},
        {"key": "helas-folly-mudcrab-1", "kind": "mudcrab", "base": "e4010:Skyrim.esm", "species": "mudcrab", "tiers": [1], "pos": [51554, 122100, -13897.7]},
        {"key": "helas-folly-mudcrab-2", "kind": "mudcrab", "base": "e4011:Skyrim.esm", "species": "mudcrab", "tiers": [1], "pos": [51554, 121716, -13961.0]},
        {"key": "helas-folly-mudcrab-3", "kind": "mudcrab", "base": "e4010:Skyrim.esm", "species": "mudcrab", "tiers": [1], "pos": [51170, 121908, -13930.8]},
        {"key": "helas-folly-mudcrab-4", "kind": "mudcrab", "base": "e4011:Skyrim.esm", "species": "mudcrab", "tiers": [1], "pos": [51362, 121716, -13978.1]},
        {"key": "helas-folly-mudcrab-5", "kind": "mudcrab", "base": "e4010:Skyrim.esm", "species": "mudcrab", "tiers": [1], "pos": [51842, 122388, -13839.3]},
        {"key": "helas-folly-argonian-bandit-1", "kind": "argonian-bandit", "base": "c3c9f:Skyrim.esm", "species": "argonian", "tiers": [1], "pos": [50978, 122292, -13930.2]},
        {"key": "helas-folly-slaughterfish-1", "kind": "slaughterfish", "base": "23ab8:Skyrim.esm", "species": "slaughterfish", "tiers": [2, 3, 4], "pos": [50114, 122100, -14120.0]},
        {"key": "helas-folly-slaughterfish-2", "kind": "slaughterfish", "base": "23ab8:Skyrim.esm", "species": "slaughterfish", "tiers": [2, 3, 4], "pos": [50978, 120852, -14120.0]},
        {"key": "helas-folly-slaughterfish-3", "kind": "slaughterfish", "base": "23ab8:Skyrim.esm", "species": "slaughterfish", "tiers": [2, 3, 4], "pos": [50210, 122484, -14120.0]},
        {"key": "helas-folly-slaughterfish-4", "kind": "slaughterfish", "base": "23ab8:Skyrim.esm", "species": "slaughterfish", "tiers": [2, 3, 4], "pos": [50498, 123060, -14120.0]},
        {"key": "helas-folly-slaughterfish-5", "kind": "slaughterfish", "base": "23ab8:Skyrim.esm", "species": "slaughterfish", "tiers": [2, 3, 4], "pos": [51554, 123348, -14120.0]},
        {"key": "helas-folly-bandit-1", "kind": "bandit", "base": "39cff:Skyrim.esm", "species": "imperial", "tiers": [2, 3, 4], "pos": [51650, 122196, -13894.5]},
        {"key": "helas-folly-slaughterfish-6", "kind": "slaughterfish", "base": "23ab8:Skyrim.esm", "species": "slaughterfish", "tiers": [3, 4], "pos": [50306, 121620, -14120.0]},
        {"key": "helas-folly-horker-1", "kind": "horker", "base": "23ab1:Skyrim.esm", "species": "horker", "tiers": [3, 4], "pos": [51746, 122484, -13872.3]},
        {"key": "helas-folly-horker-2", "kind": "horker", "base": "23ab1:Skyrim.esm", "species": "horker", "tiers": [3, 4], "pos": [51266, 121812, -13954.5]},
        {"key": "helas-folly-horker-3", "kind": "horker", "base": "23ab1:Skyrim.esm", "species": "horker", "tiers": [3, 4], "pos": [51170, 122580, -13945.8]},
        {"key": "helas-folly-horker-4", "kind": "horker", "base": "23ab1:Skyrim.esm", "species": "horker", "tiers": [3, 4], "pos": [51458, 121812, -13939.6]},
        {"key": "helas-folly-horker-5", "kind": "horker", "base": "23ab1:Skyrim.esm", "species": "horker", "tiers": [3, 4], "pos": [51362, 122676, -13926.9]},
        {"key": "helas-folly-horker-6", "kind": "horker", "base": "23ab1:Skyrim.esm", "species": "horker", "tiers": [3, 4], "pos": [51554, 122484, -13902.0]},
        {"key": "helas-folly-slaughterfish-7", "kind": "slaughterfish", "base": "23ab8:Skyrim.esm", "species": "slaughterfish", "tiers": [4], "pos": [51266, 123444, -14120.0]},
        {"key": "helas-folly-slaughterfish-8", "kind": "slaughterfish", "base": "23ab8:Skyrim.esm", "species": "slaughterfish", "tiers": [4], "pos": [50210, 121332, -14120.0]},
        {"key": "helas-folly-horker-7", "kind": "horker", "base": "23ab1:Skyrim.esm", "species": "horker", "tiers": [4], "pos": [50882, 121812, -14016.3]},
        {"key": "helas-folly-horker-8", "kind": "horker", "base": "23ab1:Skyrim.esm", "species": "horker", "tiers": [4], "pos": [51074, 121908, -13949.4]},
        {"key": "helas-folly-horker-9", "kind": "horker", "base": "23ab1:Skyrim.esm", "species": "horker", "tiers": [4], "pos": [50978, 122388, -13940.3]}
      ]
    },
    {
      "id": "tumble-arch-pass",
      "name": "Tumble Arch Pass",
      "hold": "the Pale",
      "theme": "den",
      "at": [67430, 30700, -7100],
      "reach": 2800,
      "chests": {"16421:Skyrim.esm": "end"},
      "out": ["163ff:Skyrim.esm", "46731:Skyrim.esm"],
      "wants": {"2": {"snow-sabre-cat": 3, "ice-wolf": 5, "snow-bear": 2, "boss": "snow-bear"}, "3": {"snow-sabre-cat": 5, "ice-wolf": 7, "snow-bear": 3, "boss": "snow-bear"}},
      "seeds": [[67430, 30910, -7153]],
      "bossBy": [68817.0, 29984.9, -7047.8],
      "front": {"pos": [77342.5, 33981.0, -8265.0], "rot": [0, 0, 245.8]},
      "spots": [
        {"key": "tumble-arch-pass-snow-bear-boss-1", "kind": "snow-bear", "base": "23a8c:Skyrim.esm", "species": "bear", "tiers": [2, 3], "pos": [68774, 30124, -7056.1], "boss": true},
        {"key": "tumble-arch-pass-snow-sabre-cat-1", "kind": "snow-sabre-cat", "base": "23ab6:Skyrim.esm", "species": "sabre-cat", "tiers": [2, 3], "pos": [67430, 30910, -7148.2]},
        {"key": "tumble-arch-pass-snow-sabre-cat-2", "kind": "snow-sabre-cat", "base": "23ab6:Skyrim.esm", "species": "sabre-cat", "tiers": [2, 3], "pos": [67622, 30316, -6995.8]},
        {"key": "tumble-arch-pass-snow-sabre-cat-3", "kind": "snow-sabre-cat", "base": "23ab6:Skyrim.esm", "species": "sabre-cat", "tiers": [2, 3], "pos": [67334, 30700, -7104.4]},
        {"key": "tumble-arch-pass-ice-wolf-1", "kind": "ice-wolf", "base": "23abf:Skyrim.esm", "species": "wolf", "tiers": [2, 3], "pos": [67142, 30604, -7083.0]},
        {"key": "tumble-arch-pass-ice-wolf-2", "kind": "ice-wolf", "base": "23abf:Skyrim.esm", "species": "wolf", "tiers": [2, 3], "pos": [67430, 30412, -7010.6]},
        {"key": "tumble-arch-pass-ice-wolf-3", "kind": "ice-wolf", "base": "23abf:Skyrim.esm", "species": "wolf", "tiers": [2, 3], "pos": [66950, 30412, -6982.6]},
        {"key": "tumble-arch-pass-ice-wolf-4", "kind": "ice-wolf", "base": "23abf:Skyrim.esm", "species": "wolf", "tiers": [2, 3], "pos": [67142, 30412, -6982.1]},
        {"key": "tumble-arch-pass-ice-wolf-5", "kind": "ice-wolf", "base": "23abf:Skyrim.esm", "species": "wolf", "tiers": [2, 3], "pos": [67430, 31180, -7180.1]},
        {"key": "tumble-arch-pass-snow-bear-1", "kind": "snow-bear", "base": "23a8c:Skyrim.esm", "species": "bear", "tiers": [2, 3], "pos": [67238, 30988, -7138.5]},
        {"key": "tumble-arch-pass-snow-bear-2", "kind": "snow-bear", "base": "23a8c:Skyrim.esm", "species": "bear", "tiers": [2, 3], "pos": [66950, 30892, -7112.5]},
        {"key": "tumble-arch-pass-snow-sabre-cat-4", "kind": "snow-sabre-cat", "base": "23ab6:Skyrim.esm", "species": "sabre-cat", "tiers": [3], "pos": [67622, 30988, -7160.0]},
        {"key": "tumble-arch-pass-snow-sabre-cat-5", "kind": "snow-sabre-cat", "base": "23ab6:Skyrim.esm", "species": "sabre-cat", "tiers": [3], "pos": [67142, 30796, -7111.3]},
        {"key": "tumble-arch-pass-ice-wolf-6", "kind": "ice-wolf", "base": "23abf:Skyrim.esm", "species": "wolf", "tiers": [3], "pos": [67238, 31180, -7161.2]},
        {"key": "tumble-arch-pass-ice-wolf-7", "kind": "ice-wolf", "base": "23abf:Skyrim.esm", "species": "wolf", "tiers": [3], "pos": [67526, 30604, -7057.5]},
        {"key": "tumble-arch-pass-snow-bear-3", "kind": "snow-bear", "base": "23a8c:Skyrim.esm", "species": "bear", "tiers": [3], "pos": [66758, 30796, -7114.7]}
      ]
    },
    {
      "id": "blizzard-rest",
      "name": "Blizzard Rest",
      "hold": "the Pale",
      "theme": "den",
      "at": [38921, 38885, -8581],
      "reach": 2800,
      "chests": {"c899c:Skyrim.esm": "end"},
      "out": ["34165:Skyrim.esm", "34167:Skyrim.esm", "34168:Skyrim.esm"],
      "wants": {"3": {"giant": 2, "mammoth": 1, "boss": "giant"}},
      "seeds": [[39199.4, 37333.4, -9298.8], [39988.8, 37792.4, -9302.0]],
      "bossAt": [38920.6, 38885.2, -8581.1],
      "front": {"pos": [40768.0, 47445.3, -8781.3], "rot": [0, 0, 192.2]},
      "spots": [
        {"key": "blizzard-rest-giant-boss-1", "kind": "giant", "base": "30437:Skyrim.esm", "species": "giant", "tiers": [3], "pos": [38920.6, 38885.2, -8581.5], "boss": true},
        {"key": "blizzard-rest-giant-1", "kind": "giant", "base": "30437:Skyrim.esm", "species": "giant", "tiers": [3], "pos": [39199.4, 37333.4, -9289.0]},
        {"key": "blizzard-rest-giant-2", "kind": "giant", "base": "30438:Skyrim.esm", "species": "giant", "tiers": [3], "pos": [39988.8, 37792.4, -9274.2]},
        {"key": "blizzard-rest-mammoth-1", "kind": "mammoth", "base": "23ab4:Skyrim.esm", "species": "mammoth", "tiers": [3], "pos": [38633, 38885, -8550.2]}
      ]
    },
    {
      "id": "falkreath-watchtower",
      "name": "Falkreath Watchtower",
      "hold": "Falkreath",
      "theme": "warlock",
      "at": [-35219, -72845, 1461],
      "reach": 2200,
      "chests": {"9868d:Skyrim.esm": "end"},
      "out": ["9868c:Skyrim.esm"],
      "wants": {"1": {"skeleton": 6}, "2": {"skeleton": 7, "ghost": 4, "boss": "ghost"}, "3": {"skeleton": 8, "ghost": 7, "boss": "necromancer"}},
      "seeds": [],
      "bossBy": [-35249.2, -72989.6, 1449.8],
      "front": {"pos": [-36787.8, -63852.9, 699.9], "rot": [0, 0, 169.7]},
      "spots": [
        {"key": "falkreath-watchtower-ghost-boss-1", "kind": "ghost", "base": "9cb62:Skyrim.esm", "species": "skeletonnecro", "tiers": [2], "pos": [-35123, -73037, 1471.5], "boss": true},
        {"key": "falkreath-watchtower-necromancer-boss-1", "kind": "necromancer", "base": "551b0:Skyrim.esm", "species": "breton", "tiers": [3], "pos": [-35123, -73037, 1471.5], "boss": true},
        {"key": "falkreath-watchtower-skeleton-1", "kind": "skeleton", "base": "2d1de:Skyrim.esm", "species": "skeleton", "tiers": [1, 2, 3], "pos": [-35123, -72941, 1053.3]},
        {"key": "falkreath-watchtower-skeleton-2", "kind": "skeleton", "base": "2d1fc:Skyrim.esm", "species": "skeleton", "tiers": [1, 2, 3], "pos": [-35219, -72653, 731.6]},
        {"key": "falkreath-watchtower-skeleton-3", "kind": "skeleton", "base": "2d1e0:Skyrim.esm", "species": "skeleton", "tiers": [1, 2, 3], "pos": [-35123, -72557, 1389.9]},
        {"key": "falkreath-watchtower-skeleton-4", "kind": "skeleton", "base": "2d1fd:Skyrim.esm", "species": "skeleton", "tiers": [1, 2, 3], "pos": [-35219, -72845, 1474.9]},
        {"key": "falkreath-watchtower-skeleton-5", "kind": "skeleton", "base": "2d1de:Skyrim.esm", "species": "skeleton", "tiers": [1, 2, 3], "pos": [-35315, -73037, 862.8]},
        {"key": "falkreath-watchtower-skeleton-6", "kind": "skeleton", "base": "2d1fc:Skyrim.esm", "species": "skeleton", "tiers": [1, 2, 3], "pos": [-35219, -73229, 461.0]},
        {"key": "falkreath-watchtower-skeleton-7", "kind": "skeleton", "base": "2d1e0:Skyrim.esm", "species": "skeleton", "tiers": [2, 3], "pos": [-35507, -72845, 703.0]},
        {"key": "falkreath-watchtower-ghost-1", "kind": "ghost", "base": "9cb62:Skyrim.esm", "species": "skeletonnecro", "tiers": [2, 3], "pos": [-35027, -72749, 1143.9]},
        {"key": "falkreath-watchtower-ghost-2", "kind": "ghost", "base": "9cb62:Skyrim.esm", "species": "skeletonnecro", "tiers": [2, 3], "pos": [-35411, -72653, 723.6]},
        {"key": "falkreath-watchtower-ghost-3", "kind": "ghost", "base": "e77da:Skyrim.esm", "species": "skeletonnecro", "tiers": [2, 3], "pos": [-35507, -73229, 443.9]},
        {"key": "falkreath-watchtower-ghost-4", "kind": "ghost", "base": "9cb62:Skyrim.esm", "species": "skeletonnecro", "tiers": [2, 3], "pos": [-35411, -72557, 1499.8]},
        {"key": "falkreath-watchtower-skeleton-8", "kind": "skeleton", "base": "2d1fd:Skyrim.esm", "species": "skeleton", "tiers": [3], "pos": [-35507, -72461, 740.1]},
        {"key": "falkreath-watchtower-ghost-5", "kind": "ghost", "base": "9cb62:Skyrim.esm", "species": "skeletonnecro", "tiers": [3], "pos": [-35795, -73229, 396.8]},
        {"key": "falkreath-watchtower-ghost-6", "kind": "ghost", "base": "e77da:Skyrim.esm", "species": "skeletonnecro", "tiers": [3], "pos": [-35507, -73037, 724.6]},
        {"key": "falkreath-watchtower-ghost-7", "kind": "ghost", "base": "9cb62:Skyrim.esm", "species": "skeletonnecro", "tiers": [3], "pos": [-35987, -72557, 678.7]}
      ]
    },
    {
      "id": "evergreen-grove",
      "name": "Evergreen Grove",
      "hold": "Falkreath",
      "theme": "den",
      "at": [-51000, -68100, -900],
      "reach": 2200,
      "chests": {"9460de:Thornswood-Content.esp": "end"},
      "out": ["2c79d:Skyrim.esm", "2c79e:Skyrim.esm"],
      "wants": {"1": {"timber-wolf": 6}, "2": {"timber-wolf": 10, "boss": "bear"}, "3": {"spriggan": 7, "boss": "spriggan-matron"}},
      "seeds": [[-50074.9, -68564.9, -840.8]],
      "bossAt": [-51799.0, -68364.7, -954.5],
      "made": {"base": "20667:Skyrim.esm", "cell": "9be0:Skyrim.esm", "pos": [-51559, -68565, -957.5], "turn": 130},
      "front": {"pos": [-60368.3, -67425.7, -452.2], "rot": [0, 0, 96.3]},
      "spots": [
        {"key": "evergreen-grove-bear-boss-1", "kind": "bear", "base": "23a8a:Skyrim.esm", "species": "bear", "tiers": [2], "pos": [-51799.0, -68364.7, -948.1], "boss": true},
        {"key": "evergreen-grove-spriggan-matron-boss-1", "kind": "spriggan-matron", "base": "f3905:Skyrim.esm", "species": "sprigganmatron", "tiers": [3], "pos": [-51799.0, -68364.7, -948.1], "boss": true},
        {"key": "evergreen-grove-timber-wolf-1", "kind": "timber-wolf", "base": "23abe:Skyrim.esm", "species": "wolf", "tiers": [1, 2], "pos": [-50074.9, -68564.9, -835.2]},
        {"key": "evergreen-grove-timber-wolf-2", "kind": "timber-wolf", "base": "23abe:Skyrim.esm", "species": "wolf", "tiers": [1, 2], "pos": [-50904, -68196, -1007.0]},
        {"key": "evergreen-grove-timber-wolf-3", "kind": "timber-wolf", "base": "23abe:Skyrim.esm", "species": "wolf", "tiers": [1, 2], "pos": [-51096, -68004, -1009.0]},
        {"key": "evergreen-grove-timber-wolf-4", "kind": "timber-wolf", "base": "23abe:Skyrim.esm", "species": "wolf", "tiers": [1, 2], "pos": [-51096, -68196, -1002.9]},
        {"key": "evergreen-grove-timber-wolf-5", "kind": "timber-wolf", "base": "23abe:Skyrim.esm", "species": "wolf", "tiers": [1, 2], "pos": [-50904, -67716, -1023.9]},
        {"key": "evergreen-grove-timber-wolf-6", "kind": "timber-wolf", "base": "23abe:Skyrim.esm", "species": "wolf", "tiers": [1, 2], "pos": [-51288, -67908, -1008.7]},
        {"key": "evergreen-grove-timber-wolf-7", "kind": "timber-wolf", "base": "23abe:Skyrim.esm", "species": "wolf", "tiers": [2], "pos": [-50712, -67908, -1030.7]},
        {"key": "evergreen-grove-timber-wolf-8", "kind": "timber-wolf", "base": "23abe:Skyrim.esm", "species": "wolf", "tiers": [2], "pos": [-50712, -68100, -1031.2]},
        {"key": "evergreen-grove-timber-wolf-9", "kind": "timber-wolf", "base": "23abe:Skyrim.esm", "species": "wolf", "tiers": [2], "pos": [-51000, -68388, -983.5]},
        {"key": "evergreen-grove-timber-wolf-10", "kind": "timber-wolf", "base": "23abe:Skyrim.esm", "species": "wolf", "tiers": [2], "pos": [-50904, -67908, -1022.0]},
        {"key": "evergreen-grove-spriggan-1", "kind": "spriggan", "base": "23ab9:Skyrim.esm", "species": "spriggan", "tiers": [3], "pos": [-50074.9, -68564.9, -835.2]},
        {"key": "evergreen-grove-spriggan-2", "kind": "spriggan", "base": "23ab9:Skyrim.esm", "species": "spriggan", "tiers": [3], "pos": [-51000, -68292, -994.6]},
        {"key": "evergreen-grove-spriggan-3", "kind": "spriggan", "base": "23ab9:Skyrim.esm", "species": "spriggan", "tiers": [3], "pos": [-51192, -68388, -978.4]},
        {"key": "evergreen-grove-spriggan-4", "kind": "spriggan", "base": "23ab9:Skyrim.esm", "species": "spriggan", "tiers": [3], "pos": [-51000, -68100, -1008.7]},
        {"key": "evergreen-grove-spriggan-5", "kind": "spriggan", "base": "23ab9:Skyrim.esm", "species": "spriggan", "tiers": [3], "pos": [-50808, -68100, -1015.7]},
        {"key": "evergreen-grove-spriggan-6", "kind": "spriggan", "base": "23ab9:Skyrim.esm", "species": "spriggan", "tiers": [3], "pos": [-51288, -67908, -1008.7]},
        {"key": "evergreen-grove-spriggan-7", "kind": "spriggan", "base": "23ab9:Skyrim.esm", "species": "spriggan", "tiers": [3], "pos": [-51000, -67812, -1018.9]}
      ]
    }
  ]
},
"dungeon-claims.json":{
  "about": "Which dungeons and camps may be claimed, and by whom, from the designer's hold lists (#9586). A dungeon with no row here is claimed by nobody. hold: the hold it is in. rooms: the place's own rooms, the first its main one. area: its ground outdoors, a middle and a reach in game units; a place with ground and no rooms is claimed at a chest there. camp: the outdoor camp with tiers it is, by its id in dungeon-camps.json, whose enemies are the ones to clear. chest: only a chest there is claimed, as storage, never the place. clear: how many times it has to be cleared first, at which tier or higher (left out: any), and the hours to wait after that. people: how many of a party stand there. factions: the party is this faction's, or any one faction's. leader: only a Leader claims it. expert: one of them is an Expert of that trade. nobody: why nobody claims it. game/gamemode/dungeon-claims.ts reads it.",
  "places": [
    {"name": "Bleakwind Basin", "area": {"world": "3c:Skyrim.esm", "at": [917, 2351], "reach": 3840}, "hold": "whiterun"},
    {"name": "Halted Stream Camp", "rooms": ["43fab:Skyrim.esm"], "area": {"world": "3c:Skyrim.esm", "at": [16100, 19048], "reach": 3584}, "clear": {"times": 1}, "people": 3, "factions": ["Bandits"], "hold": "whiterun"},
    {"name": "Silent Moons Camp", "rooms": ["15211:Skyrim.esm"], "area": {"world": "3c:Skyrim.esm", "at": [2047, 15784], "reach": 4864}, "clear": {"times": 1}, "people": 4, "expert": "blacksmith", "hold": "whiterun"},
    {"name": "Redoran's Retreat", "rooms": ["15224:Skyrim.esm"], "clear": {"tier": 4, "times": 10, "hours": 24}, "people": 5, "factions": ["Bandits"], "hold": "whiterun"},
    {"name": "Fort Greymoor", "rooms": ["1527c:Skyrim.esm", "352c7:Skyrim.esm"], "nobody": "The Skyrim Army holds Fort Greymoor, so nobody claims it.", "hold": "whiterun"},
    {"name": "Fellglow Keep", "rooms": ["3ff10:Skyrim.esm", "15283:Skyrim.esm", "c9dab:Skyrim.esm"], "clear": {"tier": 4, "times": 1, "hours": 24}, "people": 5, "factions": "any", "expert": "mage", "hold": "whiterun"},
    {"name": "Fort Snowhawk", "rooms": ["15276:Skyrim.esm", "563e2:Skyrim.esm"], "factions": ["Skyrim Army"], "leader": true, "hold": "morthal"},
    {"name": "Robber's Gorge", "camp": "robbers-gorge", "rooms": ["778f1:Skyrim.esm"], "area": {"world": "3c:Skyrim.esm", "at": [-80515, 45382], "reach": 5632}, "clear": {"times": 1}, "hold": "morthal"},
    {"name": "Kjenstag Ruins", "camp": "kjenstag-ruins", "chest": true, "area": {"world": "3c:Skyrim.esm", "at": [-18282, 72194], "reach": 2560}, "clear": {"times": 1}, "hold": "morthal"},
    {"name": "Riverside Bandit Camp", "camp": "riverside-bandit-camp", "area": {"world": "3c:Skyrim.esm", "at": [-88370, 82980], "reach": 2560}, "clear": {"times": 1}, "factions": ["Bandits"], "hold": "morthal"},
    {"name": "Talking Stone Camp", "camp": "talking-stone-camp", "area": {"world": "3c:Skyrim.esm", "at": [-69382, 23402], "reach": 5120}, "clear": {"times": 1}, "hold": "morthal"},
    {"name": "Shrine of Mehrunes Dagon", "rooms": ["2529e:Skyrim.esm"], "clear": {"tier": 5, "times": 1, "hours": 24}, "people": 5, "factions": ["Daedric Cults"], "hold": "dawnstar"},
    {"name": "Wreck of the Brinehammer", "rooms": ["94322:Skyrim.esm"], "area": {"world": "3c:Skyrim.esm", "at": [-2483, 119159], "reach": 3072}, "clear": {"times": 5}, "people": 2, "hold": "dawnstar"},
    {"name": "Rockwallow Mine", "rooms": ["2e760:Skyrim.esm"], "expert": "miner", "hold": "dawnstar"},
    {"name": "Dawnstar Sanctuary", "rooms": ["193ee:Skyrim.esm"], "clear": {"tier": 5, "times": 3, "hours": 24}, "people": 5, "factions": ["Dark Brotherhood"], "hold": "dawnstar"},
    {"name": "Nightcaller Temple", "rooms": ["9aa4a:Skyrim.esm"], "clear": {"tier": 4, "times": 5, "hours": 24}, "people": 5, "factions": ["Daedric Cults"], "hold": "dawnstar"},
    {"name": "Fort Fellhammer", "rooms": ["15284:Skyrim.esm", "446bf:Skyrim.esm"], "area": {"world": "3c:Skyrim.esm", "at": [43548, 70434], "reach": 2816}, "clear": {"times": 1}, "people": 5, "hold": "dawnstar"},
    {"name": "Fort Dunstad", "rooms": ["15282:Skyrim.esm", "52390:Skyrim.esm", "5258c:Skyrim.esm"], "area": {"world": "3c:Skyrim.esm", "at": [29566, 62600], "reach": 2304}, "clear": {"tier": 4, "times": 1, "hours": 24}, "people": 5, "factions": "any", "hold": "dawnstar"},
    {"name": "Hela's Folly", "camp": "helas-folly", "area": {"world": "3c:Skyrim.esm", "at": [51503, 122473], "reach": 2560}, "clear": {"tier": 4, "times": 1}, "hold": "dawnstar"},
    {"name": "Blizzard Rest", "camp": "blizzard-rest", "chest": true, "area": {"world": "3c:Skyrim.esm", "at": [39455, 38109], "reach": 3072}, "clear": {"times": 1}, "hold": "dawnstar"},
    {"name": "Falkreath Watchtower", "camp": "falkreath-watchtower", "area": {"world": "3c:Skyrim.esm", "at": [-35219, -72845], "reach": 2560}, "clear": {"tier": 3, "times": 1}, "people": 2, "hold": "falkreath"},
    {"name": "Fort Neugrad", "rooms": ["15277:Skyrim.esm", "1ce8a:Skyrim.esm"], "people": 5, "factions": ["Skyrim Army"], "hold": "falkreath"},
    {"name": "Bloodlet Throne", "rooms": ["16ea1:Skyrim.esm"], "clear": {"tier": 4, "times": 5, "hours": 24}, "hold": "falkreath"},
    {"name": "Embershard Mine", "rooms": ["b6be6:Skyrim.esm"], "clear": {"times": 1}, "expert": "miner", "hold": "falkreath"},
    {"name": "Cracked Tusk Keep", "rooms": ["1526a:Skyrim.esm", "65ab6:Skyrim.esm"], "area": {"world": "3c:Skyrim.esm", "at": [-54828, -87436], "reach": 3328}, "clear": {"tier": 4, "times": 3, "hours": 24}, "hold": "falkreath"},
    {"name": "Dark Brotherhood Sanctuary", "rooms": ["ad5a1:Skyrim.esm"], "people": 5, "factions": ["Dark Brotherhood"], "hold": "falkreath"},
    {"name": "Ilinalta's Deep", "rooms": ["15258:Skyrim.esm", "3fc8f:Skyrim.esm"], "clear": {"tier": 4, "times": 3, "hours": 24}, "people": 2, "hold": "falkreath"},
    {"name": "Knifepoint Ridge", "rooms": ["79f9f:Skyrim.esm"], "area": {"world": "3c:Skyrim.esm", "at": [-70685, -67289], "reach": 3584}, "clear": {"tier": 4, "times": 3, "hours": 24}, "people": 3, "hold": "falkreath"}
  ]
},
"dungeon-people.json":{
  "about": "People a dungeon needs that Skyrim has no record of (#9578, scripts/mods/dungeon_copies.py, PEOPLE OF ITS OWN). A row's key is its record's editor id, which its form id is worked out from, so a key is never changed. as is one of Skyrim's own people or leveled lists: whose face, race, fighting, health and factions the game gives them, picked for each one that stands. name, outfit and carries (item, how many) are their own; a creature has neither outfit nor carries and keeps what it is made after has (#9579). dressedAs is the form id of an animal's own record, by which a Hunter dresses its body as they do the animal it is made after (game/gamemode/scripted-activators.ts). loot is what their body always holds besides its pile (game/gamemode/dungeon-loot.ts, PLACE_GOODS). outfits are sets of armour Skyrim has no outfit of. The tier table (dungeon-tiers.json) names a row by its key where it names a base of Skyrim's.",
  "outfits": {
    "ThornswoodOutfitNordicCarved": ["1cd97:Dragonborn.esm", "1cd96:Dragonborn.esm", "1cd98:Dragonborn.esm"]
  },
  "fighters": {
    "shadowscale-leader": {"like": "3def5:Skyrim.esm", "level": 16, "health": 100, "magicka": -25, "stamina": 50, "class": "1ce17:Skyrim.esm", "style": "86f4f:Skyrim.esm", "ai": "0204320300020000000000000000000000000000", "skills": "343a0f2a141a2a0f0f0f0f140f0f0f0f0f0f0000000000000000000000000000000000003b011900a000030000000000017e5400", "factions": ["1bcc0:Skyrim.esm"], "perks": ["52d50:Skyrim.esm", "52d51:Skyrim.esm", "3fffa:Skyrim.esm", "5f592:Skyrim.esm", "5f56f:Skyrim.esm", "c5c05:Skyrim.esm", "3af83:Skyrim.esm", "3af84:Skyrim.esm", "101075:Skyrim.esm", "51b1b:Skyrim.esm", "58f6c:Skyrim.esm"]},
    "traveler": {"level": 1, "health": 0, "magicka": 0, "stamina": 0, "class": "17008:Skyrim.esm", "ai": "0002320300000000000000000000000000000000", "skills": "050505050505050505050505050505050505000000000000000000000000000000000000370025003100030000000000017e5400", "factions": [], "perks": []},
    "companion": {"like": "3def5:Skyrim.esm", "level": 25, "health": 300, "magicka": 0, "stamina": 100, "class": "1ce17:Skyrim.esm", "style": "86f4f:Skyrim.esm", "ai": "0004320300020000000000000000000000000000", "skills": "343a0f2a141a2a0f0f0f0f140f0f0f0f0f0f0000000000000000000000000000000000003b011900a000030000000000017e5400", "factions": [], "perks": ["52d50:Skyrim.esm", "52d51:Skyrim.esm", "3fffa:Skyrim.esm", "5f592:Skyrim.esm", "5f56f:Skyrim.esm", "c5c05:Skyrim.esm", "3af83:Skyrim.esm", "3af84:Skyrim.esm", "101075:Skyrim.esm", "51b1b:Skyrim.esm", "58f6c:Skyrim.esm"]}
  },
  "people": {
    "ThornswoodDeserterStuddedMelee1H": {"name": "Skyrim Army Deserter", "as": "39cfc:Skyrim.esm", "outfit": "37c52:Skyrim.esm", "carries": [["12eb7:Skyrim.esm", 1], ["12eb6:Skyrim.esm", 1]]},
    "ThornswoodDeserterStuddedMelee2H": {"name": "Skyrim Army Deserter", "as": "3dec8:Skyrim.esm", "outfit": "37c52:Skyrim.esm", "carries": [["1359d:Skyrim.esm", 1]]},
    "ThornswoodDeserterStuddedMissile": {"name": "Skyrim Army Deserter", "as": "1e770:Skyrim.esm", "outfit": "37c52:Skyrim.esm", "carries": [["13985:Skyrim.esm", 1], ["1397d:Skyrim.esm", 24], ["1397e:Skyrim.esm", 1]]},
    "ThornswoodDeserterScaledMelee1H": {"name": "Skyrim Army Deserter", "as": "39cfc:Skyrim.esm", "outfit": "37c50:Skyrim.esm", "carries": [["13982:Skyrim.esm", 1], ["12eb6:Skyrim.esm", 1]]},
    "ThornswoodDeserterScaledMelee2H": {"name": "Skyrim Army Deserter", "as": "3dec8:Skyrim.esm", "outfit": "37c50:Skyrim.esm", "carries": [["13980:Skyrim.esm", 1]]},
    "ThornswoodDeserterScaledMissile": {"name": "Skyrim Army Deserter", "as": "1e770:Skyrim.esm", "outfit": "37c50:Skyrim.esm", "carries": [["13985:Skyrim.esm", 1], ["1397d:Skyrim.esm", 24], ["1397e:Skyrim.esm", 1]]},
    "ThornswoodDeserterSteelMelee1H": {"name": "Skyrim Army Deserter", "as": "39cfc:Skyrim.esm", "outfit": "28b44:Skyrim.esm", "carries": [["13989:Skyrim.esm", 1], ["13955:Skyrim.esm", 1]]},
    "ThornswoodDeserterSteelMelee2H": {"name": "Skyrim Army Deserter", "as": "3dec8:Skyrim.esm", "outfit": "28b44:Skyrim.esm", "carries": [["13987:Skyrim.esm", 1]]},
    "ThornswoodDeserterSteelMissile": {"name": "Skyrim Army Deserter", "as": "1e770:Skyrim.esm", "outfit": "28b44:Skyrim.esm", "carries": [["3b562:Skyrim.esm", 1], ["1397f:Skyrim.esm", 24], ["13986:Skyrim.esm", 1]]},
    "ThornswoodDeserterLeatherMelee1H": {"name": "Skyrim Army Deserter", "as": "39cfc:Skyrim.esm", "outfit": "57a2d:Skyrim.esm", "carries": [["13983:Skyrim.esm", 1]]},
    "ThornswoodDeserterLeatherMelee2H": {"name": "Skyrim Army Deserter", "as": "3dec8:Skyrim.esm", "outfit": "57a2d:Skyrim.esm", "carries": [["13984:Skyrim.esm", 1]]},
    "ThornswoodDeserterLeatherMissile": {"name": "Skyrim Army Deserter", "as": "1e770:Skyrim.esm", "outfit": "57a2d:Skyrim.esm", "carries": [["13985:Skyrim.esm", 1], ["1397f:Skyrim.esm", 24], ["13986:Skyrim.esm", 1]]},
    "ThornswoodDeserterCarvedMelee1H": {"name": "Skyrim Army Deserter", "as": "39cfc:Skyrim.esm", "outfit": "ThornswoodOutfitNordicCarved", "carries": [["2c66f:Skyrim.esm", 1]]},
    "ThornswoodDeserterCarvedMelee2H": {"name": "Skyrim Army Deserter", "as": "3dec8:Skyrim.esm", "outfit": "ThornswoodOutfitNordicCarved", "carries": [["1cb64:Skyrim.esm", 1]]},
    "ThornswoodDeserterCarvedMissile": {"name": "Skyrim Army Deserter", "as": "1e770:Skyrim.esm", "outfit": "ThornswoodOutfitNordicCarved", "carries": [["302ca:Skyrim.esm", 1], ["34182:Skyrim.esm", 24], ["1397e:Skyrim.esm", 1]]},
    "ThornswoodDeserterLeader": {"name": "Deserter Leader", "as": "3df16:Skyrim.esm", "outfit": "57a24:Skyrim.esm", "carries": [["13989:Skyrim.esm", 1], ["12eb6:Skyrim.esm", 1]]},
    "ThornswoodDeserterLieutenant": {"name": "Deserter Lieutenant", "as": "3df16:Skyrim.esm", "outfit": "ThornswoodOutfitNordicCarved", "carries": [["236a5:Skyrim.esm", 1]], "loot": ["deserters' ledger"]},
    "ThornswoodArmyLieutenant": {"name": "Army Lieutenant", "as": "770af:Skyrim.esm", "outfit": "28b44:Skyrim.esm", "carries": [["13989:Skyrim.esm", 1]]},
    "ThornswoodDeserterSergeant": {"name": "Deserter Sergeant", "as": "3df16:Skyrim.esm", "outfit": "28b43:Skyrim.esm", "carries": [["13989:Skyrim.esm", 1], ["13955:Skyrim.esm", 1]]},
    "ThornswoodArmySoldier": {"name": "Army Soldier", "as": "770af:Skyrim.esm", "outfit": "28b44:Skyrim.esm", "carries": [["13989:Skyrim.esm", 1]]},
    "ThornswoodAlphaWolf": {"name": "Alpha Wolf", "as": "23abe:Skyrim.esm", "dressedAs": "91b7b5:Thornswood-Content.esp"},
    "ThornswoodHuntingWerewolf": {"name": "Hunting Werewolf", "as": "a1981:Skyrim.esm", "loot": ["werewolf pelt"]},
    "ThornswoodFeralWerewolf": {"name": "Feral Werewolf", "as": "1e791:Skyrim.esm", "loot": ["werewolf pelt"]},
    "ThornswoodImperialRenegadeMelee1H": {"name": "Imperial Renegade", "as": "39cfc:Skyrim.esm", "outfit": "ad23e:Skyrim.esm", "carries": [["135b8:Skyrim.esm", 1], ["13ab2:Skyrim.esm", 1]]},
    "ThornswoodImperialRenegadeMelee2H": {"name": "Imperial Renegade", "as": "3dec8:Skyrim.esm", "outfit": "ad23e:Skyrim.esm", "carries": [["1359d:Skyrim.esm", 1]]},
    "ThornswoodImperialRenegadeMissile": {"name": "Imperial Renegade", "as": "1e770:Skyrim.esm", "outfit": "ad23e:Skyrim.esm", "carries": [["13841:Skyrim.esm", 1], ["1397d:Skyrim.esm", 24], ["1397e:Skyrim.esm", 1]]},
    "ThornswoodRenegadeMercenaryMelee1H": {"name": "Renegade Mercenary", "as": "39cfc:Skyrim.esm", "outfit": "28b44:Skyrim.esm", "carries": [["13989:Skyrim.esm", 1], ["13955:Skyrim.esm", 1]]},
    "ThornswoodRenegadeMercenaryMelee2H": {"name": "Renegade Mercenary", "as": "3dec8:Skyrim.esm", "outfit": "28b44:Skyrim.esm", "carries": [["13987:Skyrim.esm", 1]]},
    "ThornswoodRenegadeMercenaryMissile": {"name": "Renegade Mercenary", "as": "1e770:Skyrim.esm", "outfit": "28b44:Skyrim.esm", "carries": [["3b562:Skyrim.esm", 1], ["1397f:Skyrim.esm", 24], ["13986:Skyrim.esm", 1]]},
    "ThornswoodRenegadeCaptain": {"name": "Renegade Captain", "as": "3df16:Skyrim.esm", "outfit": "ad241:Skyrim.esm", "carries": [["13989:Skyrim.esm", 1], ["135ba:Skyrim.esm", 1]]},
    "ThornswoodImperialDeserterMelee1H": {"name": "Imperial Deserter", "as": "39cfc:Skyrim.esm", "outfit": "57a28:Skyrim.esm", "carries": [["135b8:Skyrim.esm", 1], ["13ab2:Skyrim.esm", 1]]},
    "ThornswoodImperialDeserterMelee2H": {"name": "Imperial Deserter", "as": "3dec8:Skyrim.esm", "outfit": "57a28:Skyrim.esm", "carries": [["1359d:Skyrim.esm", 1]]},
    "ThornswoodImperialDeserterMissile": {"name": "Imperial Deserter", "as": "1e770:Skyrim.esm", "outfit": "57a28:Skyrim.esm", "carries": [["13841:Skyrim.esm", 1], ["1397d:Skyrim.esm", 24], ["1397e:Skyrim.esm", 1]]},
    "ThornswoodImperialDefectorMelee1H": {"name": "Imperial Defector", "as": "39cfc:Skyrim.esm", "outfit": "ad23c:Skyrim.esm", "carries": [["135b8:Skyrim.esm", 1], ["135ba:Skyrim.esm", 1]]},
    "ThornswoodImperialDefectorMelee2H": {"name": "Imperial Defector", "as": "3dec8:Skyrim.esm", "outfit": "ad23c:Skyrim.esm", "carries": [["13987:Skyrim.esm", 1]]},
    "ThornswoodImperialDefectorMissile": {"name": "Imperial Defector", "as": "1e770:Skyrim.esm", "outfit": "ad23c:Skyrim.esm", "carries": [["13841:Skyrim.esm", 1], ["1397f:Skyrim.esm", 24], ["13986:Skyrim.esm", 1]]},
    "ThornswoodImperialDeserterCaptain": {"name": "Deserter Captain", "as": "3df16:Skyrim.esm", "outfit": "ad241:Skyrim.esm", "carries": [["135b8:Skyrim.esm", 1], ["135ba:Skyrim.esm", 1]]},
    "ThornswoodLegionSoldierMelee1H": {"name": "Imperial Legion Soldier", "as": "39cfc:Skyrim.esm", "outfit": "ad23c:Skyrim.esm", "carries": [["135b8:Skyrim.esm", 1], ["135ba:Skyrim.esm", 1]]},
    "ThornswoodLegionSoldierMelee2H": {"name": "Imperial Legion Soldier", "as": "3dec8:Skyrim.esm", "outfit": "ad23c:Skyrim.esm", "carries": [["13987:Skyrim.esm", 1]]},
    "ThornswoodLegionSoldierMissile": {"name": "Imperial Legion Soldier", "as": "1e770:Skyrim.esm", "outfit": "ad23c:Skyrim.esm", "carries": [["13841:Skyrim.esm", 1], ["1397f:Skyrim.esm", 24], ["13986:Skyrim.esm", 1]]},
    "ThornswoodLegionOfficer": {"name": "Imperial Legion Officer", "as": "3df16:Skyrim.esm", "outfit": "ad241:Skyrim.esm", "carries": [["135b8:Skyrim.esm", 1], ["135ba:Skyrim.esm", 1]]},
    "ThornswoodStormcloakRenegadeMelee1H": {"name": "Stormcloak Renegade", "as": "39cfc:Skyrim.esm", "outfit": "ad244:Skyrim.esm", "carries": [["13983:Skyrim.esm", 1], ["12eb6:Skyrim.esm", 1]]},
    "ThornswoodStormcloakRenegadeMelee2H": {"name": "Stormcloak Renegade", "as": "3dec8:Skyrim.esm", "outfit": "ad244:Skyrim.esm", "carries": [["13984:Skyrim.esm", 1]]},
    "ThornswoodStormcloakRenegadeMissile": {"name": "Stormcloak Renegade", "as": "1e770:Skyrim.esm", "outfit": "ad244:Skyrim.esm", "carries": [["13985:Skyrim.esm", 1], ["1397d:Skyrim.esm", 24], ["1397e:Skyrim.esm", 1]]},
    "ThornswoodStormcloakCommander": {"name": "Stormcloak Commander", "as": "3df16:Skyrim.esm", "outfit": "8cf6b:Skyrim.esm", "carries": [["13984:Skyrim.esm", 1]]},
    "ThornswoodMythicDawnMelee1H": {"name": "Mythic Dawn Cultist", "as": "39cfc:Skyrim.esm", "outfit": "10b009:Skyrim.esm", "carries": [["13988:Skyrim.esm", 1]]},
    "ThornswoodMythicDawnMelee2H": {"name": "Mythic Dawn Cultist", "as": "3dec8:Skyrim.esm", "outfit": "10b009:Skyrim.esm", "carries": [["13987:Skyrim.esm", 1]]},
    "ThornswoodMythicDawnMissile": {"name": "Mythic Dawn Cultist", "as": "1e770:Skyrim.esm", "outfit": "10b009:Skyrim.esm", "carries": [["13985:Skyrim.esm", 1], ["1397f:Skyrim.esm", 24], ["13986:Skyrim.esm", 1]]},
    "ThornswoodMythicDawnMage": {"name": "Mythic Dawn Cultist", "as": "1e7cd:Skyrim.esm", "outfit": "10b009:Skyrim.esm", "carries": [["13986:Skyrim.esm", 1]]},
    "ThornswoodMythicDawnMaster": {"name": "Mythic Dawn Master", "as": "e1050:Skyrim.esm", "outfit": "10b009:Skyrim.esm", "carries": [["13986:Skyrim.esm", 1]]},
    "ThornswoodDremoraMelee": {"name": "Dremora", "as": "1e7af:Skyrim.esm"},
    "ThornswoodDremoraMissile": {"name": "Dremora", "as": "25d39:Skyrim.esm"},
    "ThornswoodDremoraWarlock": {"name": "Dremora", "as": "25d3a:Skyrim.esm"},
    "ThornswoodDremoraLord": {"name": "Dremora Lord", "as": "16f40:Skyrim.esm"},
    "ThornswoodMehrunesDagon": {"name": "Mehrunes Dagon", "as": "16ff8:Skyrim.esm", "outfit": "f1abf:Skyrim.esm", "carries": [["240d2:Skyrim.esm", 1]]},
    "ThornswoodBoethiahCultistMelee1H": {"name": "Boethiah Cultist", "as": "39cfc:Skyrim.esm", "outfit": "1093b0:Skyrim.esm", "carries": [["13989:Skyrim.esm", 1]]},
    "ThornswoodBoethiahCultistMelee2H": {"name": "Boethiah Cultist", "as": "3dec8:Skyrim.esm", "outfit": "1093b0:Skyrim.esm", "carries": [["13987:Skyrim.esm", 1]]},
    "ThornswoodBoethiahCultistMissile": {"name": "Boethiah Cultist", "as": "1e770:Skyrim.esm", "outfit": "1093b0:Skyrim.esm", "carries": [["13985:Skyrim.esm", 1], ["1397f:Skyrim.esm", 24], ["13986:Skyrim.esm", 1]]},
    "ThornswoodBoethiahCultistMage": {"name": "Boethiah Cultist", "as": "1e7cd:Skyrim.esm", "outfit": "1093b0:Skyrim.esm", "carries": [["13986:Skyrim.esm", 1]]},
    "ThornswoodBoethiahPriest": {"name": "Priest of Boethiah", "as": "e1050:Skyrim.esm", "outfit": "1093b0:Skyrim.esm", "carries": [["139ae:Skyrim.esm", 1]]},
    "ThornswoodVaerminaPriest": {"name": "Priest of Vaermina", "as": "e1050:Skyrim.esm", "outfit": "341fd:Skyrim.esm", "carries": [["13986:Skyrim.esm", 1]]},
    "ThornswoodRogueAssassinMelee1H": {"name": "Rogue Assassin", "as": "39cfc:Skyrim.esm", "outfit": "d3bf8:Skyrim.esm", "carries": [["13989:Skyrim.esm", 1]]},
    "ThornswoodRogueAssassinMelee2H": {"name": "Rogue Assassin", "as": "3dec8:Skyrim.esm", "outfit": "d3bf8:Skyrim.esm", "carries": [["13987:Skyrim.esm", 1]]},
    "ThornswoodRogueAssassinMissile": {"name": "Rogue Assassin", "as": "1e770:Skyrim.esm", "outfit": "d3bf8:Skyrim.esm", "carries": [["13985:Skyrim.esm", 1], ["1397f:Skyrim.esm", 24], ["13986:Skyrim.esm", 1]]},
    "ThornswoodRogueAssassinLeader": {"name": "Rogue Assassin Leader", "as": "3df16:Skyrim.esm", "outfit": "d3bf8:Skyrim.esm", "carries": [["139b1:Skyrim.esm", 1]]},
    "ThornswoodThalmorJusticiarMelee1H": {"name": "Thalmor Justiciar", "as": "2b35e:Skyrim.esm"},
    "ThornswoodThalmorCommander": {"name": "Thalmor Commander", "as": "7dcaa:Skyrim.esm"},
    "ThornswoodThalmorAgentMelee1H": {"name": "Thalmor Agent", "as": "2b35e:Skyrim.esm"},
    "ThornswoodThalmorJusticiarMissile": {"name": "Thalmor Justiciar", "as": "2b361:Skyrim.esm"},
    "ThornswoodThalmorAgentMissile": {"name": "Thalmor Agent", "as": "2b361:Skyrim.esm"},
    "ThornswoodThalmorJusticiarMage": {"name": "Thalmor Justiciar", "as": "2b362:Skyrim.esm"},
    "ThornswoodThalmorAgentMage": {"name": "Thalmor Agent", "as": "2b362:Skyrim.esm"},
    "ThornswoodCallerGhost": {"name": "The Caller's Ghost", "as": "d93a7:Skyrim.esm"},
    "ThornswoodSiegeSuartez": {"name": "Suartez", "face": "e9dc0:Skyrim.esm", "fighter": "traveler", "outfit": "9595b:Skyrim.esm"},
    "ThornswoodSiegeKarthResident": {"name": "Karthwasten Resident", "face": "45805:Skyrim.esm", "fighter": "traveler", "outfit": "1dc10:Skyrim.esm", "female": true},
    "ThornswoodSiegeKarthMiner": {"name": "Karthwasten Miner", "face": "48118:Skyrim.esm", "fighter": "traveler", "outfit": "10698f:Skyrim.esm"},
    "ThornswoodSiegeKarthMercenary": {"name": "Karthwasten Mercenary", "face": "d95f4:Skyrim.esm", "fighter": "traveler", "outfit": "1e608:Skyrim.esm"},
    "ThornswoodSiegeRoadPrisoner": {"name": "Prisoner", "face": "457f6:Skyrim.esm", "fighter": "traveler", "outfit": "a1983:Skyrim.esm"},
    "ThornswoodSiegeCampPrisoner": {"name": "Prisoner", "face": "457f5:Skyrim.esm", "fighter": "traveler", "outfit": "a1983:Skyrim.esm", "female": true},
    "ThornswoodSiegeStableHand": {"name": "Stable-hand", "face": "457fc:Skyrim.esm", "fighter": "traveler", "outfit": "1dc10:Skyrim.esm"},
    "ThornswoodSiegeSiora": {"name": "Siora Raven-Eye", "face": "4428c:Skyrim.esm", "fighter": "traveler", "outfit": "43bd9:Skyrim.esm", "female": true},
    "ThornswoodSiegeDefector": {"name": "Forsworn Defector", "face": "ad7b4:Skyrim.esm", "fighter": "traveler", "outfit": "43bd9:Skyrim.esm"},
    "ThornswoodSiegeBlacksmith": {"name": "Markarth Blacksmith", "face": "45806:Skyrim.esm", "fighter": "traveler", "outfit": "a1983:Skyrim.esm", "female": true},
    "ThornswoodSiegeMinePrisonerElf": {"name": "Cidhna Mine Prisoner", "face": "45800:Skyrim.esm", "fighter": "traveler", "outfit": "a1983:Skyrim.esm"},
    "ThornswoodSiegeMinePrisonerBreton": {"name": "Cidhna Mine Prisoner", "face": "457ff:Skyrim.esm", "fighter": "traveler", "outfit": "a1983:Skyrim.esm", "female": true},
    "ThornswoodSiegeMinePrisonerNord": {"name": "Cidhna Mine Prisoner", "face": "45804:Skyrim.esm", "fighter": "traveler", "outfit": "a1983:Skyrim.esm"},
    "ThornswoodSiegeSellsword": {"name": "Uneasy Sellsword", "face": "45802:Skyrim.esm", "fighter": "traveler", "outfit": "1e608:Skyrim.esm", "female": true},
    "ThornswoodSiegeOutlaw": {"name": "Uneasy Outlaw", "face": "457fd:Skyrim.esm", "fighter": "traveler", "outfit": "1e608:Skyrim.esm"},
    "ThornswoodSiegeMaeric": {"name": "Maeric Blood-Reed", "face": "442e5:Skyrim.esm", "fighter": "traveler", "outfit": "7eabc:Skyrim.esm"},
    "ThornswoodSiegeMaericPeace": {"name": "Maeric Blood-Reed", "face": "442e5:Skyrim.esm", "fighter": "traveler", "outfit": "dab7a:Skyrim.esm"},
    "ThornswoodSiegeClaren": {"name": "Master Claren", "face": "39d4c:Skyrim.esm", "fighter": "shadowscale-leader", "outfit": "3ded3:Skyrim.esm", "carries": [["13989:Skyrim.esm", 1], ["13986:Skyrim.esm", 1]]},
    "ThornswoodSiegeResidentNordMan": {"name": "Markarth Resident", "face": "45804:Skyrim.esm", "fighter": "traveler", "outfit": "9d4b5:Skyrim.esm"},
    "ThornswoodSiegeResidentNordWoman": {"name": "Markarth Resident", "face": "d95fc:Skyrim.esm", "fighter": "traveler", "outfit": "2d75d:Skyrim.esm", "female": true},
    "ThornswoodSiegeResidentRedguardWoman": {"name": "Markarth Resident", "face": "48117:Skyrim.esm", "fighter": "traveler", "outfit": "1dc10:Skyrim.esm", "female": true},
    "ThornswoodSiegeResidentRedguardMan": {"name": "Markarth Resident", "face": "48118:Skyrim.esm", "fighter": "traveler", "outfit": "2d75e:Skyrim.esm"},
    "ThornswoodSiegeResidentDarkElfMan": {"name": "Markarth Resident", "face": "45800:Skyrim.esm", "fighter": "traveler", "outfit": "9d4b5:Skyrim.esm"},
    "ThornswoodSiegeResidentImperialWoman": {"name": "Markarth Resident", "face": "45802:Skyrim.esm", "fighter": "traveler", "outfit": "1dc10:Skyrim.esm", "female": true},
    "ThornswoodSiegeResidentHighElfMan": {"name": "Markarth Resident", "face": "45801:Skyrim.esm", "fighter": "traveler", "outfit": "2d75d:Skyrim.esm"},
    "ThornswoodSiegeResidentOldNord": {"name": "Markarth Resident", "face": "e9dc0:Skyrim.esm", "fighter": "traveler", "outfit": "2d75e:Skyrim.esm"},
    "ThornswoodSiegeResidentBretonWoman": {"name": "Markarth Resident", "face": "457ff:Skyrim.esm", "fighter": "traveler", "outfit": "9d4b5:Skyrim.esm", "female": true},
    "ThornswoodSiegeResidentBretonMan": {"name": "Markarth Resident", "face": "457f6:Skyrim.esm", "fighter": "traveler", "outfit": "1dc10:Skyrim.esm"},
    "ThornswoodFalkreathWoman": {"name": "Fleeing Woman", "face": "d95fc:Skyrim.esm", "fighter": "traveler", "outfit": "2d75d:Skyrim.esm", "female": true},
    "ThornswoodFalkreathSickWoman": {"name": "Pale Woman", "face": "45802:Skyrim.esm", "fighter": "traveler", "outfit": "1dc10:Skyrim.esm", "female": true},
    "ThornswoodFalkreathHunter": {"name": "Wandering Hunter", "face": "73fbd:Skyrim.esm", "fighter": "traveler", "outfit": "73fc7:Skyrim.esm"},
    "ThornswoodFalkreathSoldier": {"name": "Wounded Soldier", "face": "45804:Skyrim.esm", "fighter": "traveler", "outfit": "28b44:Skyrim.esm"},
    "ThornswoodFalkreathVigilant": {"name": "Old Vigilant", "face": "10c454:Skyrim.esm", "fighter": "traveler", "outfit": "b3290:Skyrim.esm"},
    "ThornswoodFalkreathFarmWoman": {"name": "Falkreath Farmer", "face": "45805:Skyrim.esm", "fighter": "traveler", "outfit": "9d4b5:Skyrim.esm", "female": true},
    "ThornswoodFalkreathFarmMan": {"name": "Falkreath Farmer", "face": "457f6:Skyrim.esm", "fighter": "traveler", "outfit": "1dc10:Skyrim.esm"},
    "ThornswoodFalkreathInnMaid": {"name": "Falkreath Serving Maid", "face": "457ff:Skyrim.esm", "fighter": "traveler", "outfit": "2d75e:Skyrim.esm", "female": true},
    "ThornswoodFalkreathTrader": {"name": "Sick Trader", "face": "45801:Skyrim.esm", "fighter": "traveler", "outfit": "2d75d:Skyrim.esm"},
    "ThornswoodFalkreathJailMan": {"name": "Sick Prisoner", "face": "457fc:Skyrim.esm", "fighter": "traveler", "outfit": "a1983:Skyrim.esm"},
    "ThornswoodFalkreathJailWoman": {"name": "Sick Prisoner", "face": "457f5:Skyrim.esm", "fighter": "traveler", "outfit": "a1983:Skyrim.esm", "female": true},
    "ThornswoodFalkreathWoodcutter": {"name": "Wounded Woodcutter", "face": "e9dc0:Skyrim.esm", "fighter": "traveler", "outfit": "2d75e:Skyrim.esm"},
    "ThornswoodFalkreathArmed": {"name": "Falkreath Mill Hand", "face": "48118:Skyrim.esm", "fighter": "traveler", "outfit": "1e608:Skyrim.esm"},
    "ThornswoodFalkreathClerk": {"name": "Falkreath Clerk", "face": "48117:Skyrim.esm", "fighter": "traveler", "outfit": "1dc10:Skyrim.esm", "female": true},
    "ThornswoodFalkreathVampireMaster": {"name": "Vampire Master", "face": "2e519:Skyrim.esm", "fighter": "traveler", "outfit": "33840:Skyrim.esm"},
    "ThornswoodFalkreathHunterFights": {"name": "Wandering Hunter", "face": "73fbd:Skyrim.esm", "fighter": "companion", "outfit": "73fc7:Skyrim.esm", "carries": [["13983:Skyrim.esm", 1]]},
    "ThornswoodFalkreathSoldierFights": {"name": "Kingdom Soldier", "face": "45804:Skyrim.esm", "fighter": "companion", "outfit": "28b44:Skyrim.esm", "carries": [["13989:Skyrim.esm", 1], ["13955:Skyrim.esm", 1]]},
    "ThornswoodFalkreathVigilantFights": {"name": "Old Vigilant", "face": "10c454:Skyrim.esm", "fighter": "companion", "outfit": "b3290:Skyrim.esm", "carries": [["13988:Skyrim.esm", 1]]},
    "ThornswoodFalkreathArmedFights": {"name": "Falkreath Mill Hand", "face": "48118:Skyrim.esm", "fighter": "companion", "outfit": "1e608:Skyrim.esm", "carries": [["13790:Skyrim.esm", 1]]}
  }
},
"dungeon-quests.json":{
 "about": "Skyrim's dungeon quests and every room whose things ask them (#10116): scripts/dev/Measure-DungeonQuests.py --data <Data> --out game/data/dungeon-quests.json",
 "quests": [
  {"quest": "89cd1:skyrim.esm", "name": "DA01dunIlinaltasDeepQST", "rooms": ["3fc8f:skyrim.esm"]},
  {"quest": "955cf:skyrim.esm", "name": "DA05_dunBloatedMansGrottoQST", "rooms": ["1fae2:skyrim.esm"]},
  {"quest": "c6020:skyrim.esm", "name": "DB11_dunKatariahQST", "rooms": ["bbb2f:skyrim.esm", "c350d:skyrim.esm"]},
  {"quest": "6bda:dawnguard.esm", "name": "DLC1_BF_DunTempleQST", "rooms": ["bb5:dawnguard.esm"]},
  {"quest": "7c4f:dawnguard.esm", "name": "DLC1dunRedwaterDenQST", "rooms": ["5eaa:dawnguard.esm", "5eab:dawnguard.esm"]},
  {"quest": "3b0fb:skyrim.esm", "name": "dunAlftandQST", "rooms": ["152c3:skyrim.esm", "69857:skyrim.esm"]},
  {"quest": "7ede5:skyrim.esm", "name": "dunAngarvundeQST", "rooms": ["152c1:skyrim.esm"]},
  {"quest": "3d721:skyrim.esm", "name": "dunAnsilvundQST", "rooms": ["152c0:skyrim.esm", "1f358:skyrim.esm"]},
  {"quest": "80b66:skyrim.esm", "name": "dunBlackreachDragonQST", "rooms": ["1ee62:skyrim.esm"]},
  {"quest": "354cc:skyrim.esm", "name": "dunBleakFallsBarrowQST", "rooms": ["371dd:skyrim.esm"]},
  {"quest": "39b3b:skyrim.esm", "name": "dunBlindCliffQST", "rooms": ["152b7:skyrim.esm"]},
  {"quest": "c19f8:skyrim.esm", "name": "dunBloodletThroneQST", "rooms": ["16ea1:skyrim.esm"]},
  {"quest": "1e437:skyrim.esm", "name": "dunBrokenOarQST", "rooms": ["ba599:skyrim.esm"]},
  {"quest": "64701:skyrim.esm", "name": "dunBthardamzQST", "rooms": ["361fa:skyrim.esm", "5a856:skyrim.esm", "5a857:skyrim.esm"]},
  {"quest": "427a0:skyrim.esm", "name": "dunDA14MorvunskarQST", "rooms": ["15239:skyrim.esm"]},
  {"quest": "3fa89:skyrim.esm", "name": "dunDarklightQST", "rooms": ["1529f:skyrim.esm", "3cbcb:skyrim.esm"]},
  {"quest": "5b0ea:skyrim.esm", "name": "dunDuskglowQST", "rooms": ["15290:skyrim.esm"]},
  {"quest": "15cc2:skyrim.esm", "name": "dunEldergleamT03", "rooms": ["3a9d6:skyrim.esm"]},
  {"quest": "b6fef:skyrim.esm", "name": "dunEmbershardQST", "rooms": ["b6be6:skyrim.esm"]},
  {"quest": "4cede:skyrim.esm", "name": "dunFolgunthurQST", "rooms": ["ab531:skyrim.esm"]},
  {"quest": "35354:skyrim.esm", "name": "dunForelhostQST", "rooms": ["22f53:skyrim.esm"]},
  {"quest": "48121:skyrim.esm", "name": "dunFrostflowAbyssQST", "rooms": ["15274:skyrim.esm"]},
  {"quest": "cf915:skyrim.esm", "name": "dunFrostmereCryptQST", "rooms": ["abd31:skyrim.esm", "c97eb:skyrim.esm"]},
  {"quest": "2aa57:skyrim.esm", "name": "dunFrostmereToggleQST", "rooms": ["c97eb:skyrim.esm"]},
  {"quest": "e4d31:skyrim.esm", "name": "dunGauldursonQST", "rooms": ["13810:skyrim.esm", "13a78:skyrim.esm", "13a80:skyrim.esm", "15226:skyrim.esm", "165a3:skyrim.esm", "165b2:skyrim.esm", "16777:skyrim.esm", "16788:skyrim.esm", "16a04:skyrim.esm", "16a06:skyrim.esm", "16a0c:skyrim.esm", "16bd8:skyrim.esm", "16df2:skyrim.esm", "193ee:skyrim.esm", "198e2:skyrim.esm", "36a72:skyrim.esm", "3b696:skyrim.esm", "3ff10:skyrim.esm", "65ab6:skyrim.esm", "7dcfc:skyrim.esm", "803:dawnguard.esm", "80c6a:skyrim.esm", "97299:skyrim.esm", "9aa4a:skyrim.esm", "ad5a1:skyrim.esm", "c350d:skyrim.esm"]},
  {"quest": "e738f:skyrim.esm", "name": "dunGeirmundQST", "rooms": ["a5a71:skyrim.esm"]},
  {"quest": "3ad4a:skyrim.esm", "name": "dunHalldirsCairnQST", "rooms": ["15265:skyrim.esm"]},
  {"quest": "39bb5:skyrim.esm", "name": "DunHarmugstahlQST", "rooms": ["5f536:skyrim.esm"]},
  {"quest": "443f4:skyrim.esm", "name": "dunHighGateRuinsQST", "rooms": ["15262:skyrim.esm", "2f83d:skyrim.esm", "2f83e:skyrim.esm"]},
  {"quest": "3e897:skyrim.esm", "name": "dunHillgrundsTombQST", "rooms": ["15261:skyrim.esm"]},
  {"quest": "d7370:skyrim.esm", "name": "dunHillgrundsTombQSTFIN", "rooms": ["15261:skyrim.esm"]},
  {"quest": "82fbb:skyrim.esm", "name": "dunHobsFallQST", "rooms": ["1525f:skyrim.esm"]},
  {"quest": "18601:skyrim.esm", "name": "dunHunterQST", "rooms": ["1526c:skyrim.esm", "18460:skyrim.esm"]},
  {"quest": "6cd54:skyrim.esm", "name": "dunIronbindQST", "rooms": ["35604:skyrim.esm"]},
  {"quest": "91f1a:skyrim.esm", "name": "dunLabyrinthian", "rooms": ["21edb:skyrim.esm", "83559:skyrim.esm"]},
  {"quest": "aa5d6:skyrim.esm", "name": "dunLiarsRetreatQST", "rooms": ["aa20c:skyrim.esm"]},
  {"quest": "34c90:skyrim.esm", "name": "dunLostKnifeQST", "rooms": ["15251:skyrim.esm", "1a337:skyrim.esm"]},
  {"quest": "d8e56:skyrim.esm", "name": "dunMasterQST", "rooms": ["151f9:skyrim.esm", "83559:skyrim.esm", "91872:skyrim.esm", "ab531:skyrim.esm"]},
  {"quest": "55977:skyrim.esm", "name": "dunMidden01QST", "rooms": ["ae783:skyrim.esm"]},
  {"quest": "30b36:skyrim.esm", "name": "dunMistwatchQST", "rooms": ["3f516:skyrim.esm", "42bec:skyrim.esm"]},
  {"quest": "ddf8d:skyrim.esm", "name": "dunPOITundraWitchShackQST", "rooms": ["ddf7c:skyrim.esm"]},
  {"quest": "3763c:skyrim.esm", "name": "dunRagnvaldQST", "rooms": ["1522a:skyrim.esm"]},
  {"quest": "5160c:skyrim.esm", "name": "dunRannveigQST", "rooms": ["15229:skyrim.esm"]},
  {"quest": "3d26c:skyrim.esm", "name": "dunRavenscarQST", "rooms": ["a87c5:skyrim.esm"]},
  {"quest": "c1acc:skyrim.esm", "name": "dunRebelsCairnQST", "rooms": ["13810:skyrim.esm", "13a79:skyrim.esm", "151fa:skyrim.esm", "1526a:skyrim.esm", "15274:skyrim.esm", "15276:skyrim.esm", "15283:skyrim.esm", "1529c:skyrim.esm", "16209:skyrim.esm", "165a3:skyrim.esm", "16779:skyrim.esm", "1677d:skyrim.esm", "16789:skyrim.esm", "16a0c:skyrim.esm", "16a11:skyrim.esm", "16df2:skyrim.esm", "16dfe:skyrim.esm", "193ee:skyrim.esm", "1f359:skyrim.esm", "213a0:skyrim.esm", "21594:skyrim.esm", "29ab7:skyrim.esm", "3b87d:skyrim.esm", "5258c:skyrim.esm", "59398:skyrim.esm", "7947a:skyrim.esm", "803:dawnguard.esm", "80c6a:skyrim.esm", "97298:skyrim.esm", "a8b23:skyrim.esm", "a9194:skyrim.esm", "bbb2f:skyrim.esm"]},
  {"quest": "72206:skyrim.esm", "name": "dunShroudHearthBarrowQST", "rooms": ["6ccbb:skyrim.esm"]},
  {"quest": "fee11:skyrim.esm", "name": "dunSkillBooksQST", "rooms": ["193ee:skyrim.esm", "29ab7:skyrim.esm", "55215:skyrim.esm", "5b91b:skyrim.esm", "ad5a1:skyrim.esm"]},
  {"quest": "3a74a:skyrim.esm", "name": "dunSouthfringeQST", "rooms": ["20bfe:skyrim.esm"]},
  {"quest": "4ba6c:skyrim.esm", "name": "dunTalkingStoneQST", "rooms": ["15233:skyrim.esm"]},
  {"quest": "3cd36:skyrim.esm", "name": "dunTolvaldsCaveQST", "rooms": ["15201:skyrim.esm", "275d8:skyrim.esm"]},
  {"quest": "4b2a1:skyrim.esm", "name": "dunTrevasWatchQST", "rooms": ["15200:skyrim.esm"]},
  {"quest": "2125b:skyrim.esm", "name": "dunUstengravQST", "rooms": ["152aa:skyrim.esm", "270ab:skyrim.esm"]},
  {"quest": "3ed82:skyrim.esm", "name": "dunValthumeQST", "rooms": ["336fb:skyrim.esm", "33d68:skyrim.esm"]},
  {"quest": "35384:skyrim.esm", "name": "dunVolskyggeQST", "rooms": ["151fc:skyrim.esm"]},
  {"quest": "8adfa:skyrim.esm", "name": "dunVolunruudQST", "rooms": ["151fb:skyrim.esm"]},
  {"quest": "434a3:skyrim.esm", "name": "dunYngolBarrowQST", "rooms": ["151f5:skyrim.esm"]},
  {"quest": "7d8fb:skyrim.esm", "name": "dunYngvildQST", "rooms": ["151f4:skyrim.esm", "227b9:skyrim.esm"]},
  {"quest": "76c30:skyrim.esm", "name": "MG03_dunFellglowKeepQST", "rooms": ["15283:skyrim.esm"]},
  {"quest": "30b15:skyrim.esm", "name": "MQ201ThalmorEmbassy", "rooms": ["7c98b:skyrim.esm"]},
  {"quest": "16c8d:skyrim.esm", "name": "MS05_dunDeadMensRespiteQST", "rooms": ["1529d:skyrim.esm"]},
  {"quest": "1f142:skyrim.esm", "name": "MS06PotemasCatacombsDungeon", "rooms": ["261c6:skyrim.esm", "263ef:skyrim.esm", "68b99:skyrim.esm"]}
 ]
},
"dungeon-tiers.json":{
  "issue": 8100,
  "decided": "Patrick, 6 Dec 2026: one copy of each tier per dungeon, live on the server only while someone is in it; the prototype list, A on the page card q-dungeon-tier-prototypes (2:47 PM MT).",
  "about": "The dungeons that offer a pick of tiers at the door. A place as Skyrim has it is its lowest tier; every other tier it offers is a copy of all its rooms in Thornswood-Content.esp, which scripts/mods/Add-ContentRecords.py writes. A copy's own records take form ids from first: its rooms in the order cells lists them, then its navmeshes, then its placed things, each in form id order, and last the copy of its endChest, if it has one. copyIds says where each copy's ids start: the first copy at first, each next one step on. A place that offers one tier only is that tier as it stands and has no copy. waysIn and waysOut together are every door from outside a place with copies into its rooms. waysIn are the doors that offer the pick: the door, the room it opens into, and where it puts you there (pos, and rot in radians), as that door's teleport in the masters has it; the build stops when the masters say otherwise. A higher tier is entered at the same spot in its copy of that room (#8101). takenOut names things of Skyrim's standing outside a place's rooms that its tiers take out of the world, each with why (#8854). waysOut are the doors that only lead out of a higher tier: the door, the room it opens into, and why. From outside one opens the place as Skyrim has it, its lowest tier, with no pick. doorsFor names a door of a place's rooms that only the tiers listed may go through, with why; in every other tier it carries a lock no key opens. lockedOutside names a door of Skyrim's outside a place's rooms that gets that lock, with why (#9587). A room may be a worldspace, which each tier copies whole (#9541). A way out may name the tier it leads into, and its door then leads into that tier's copy and asks nothing. opened names a door of Skyrim's outside a place's rooms that a quest keeps shut, which is switched on with no lock, with why (#9541). joins names, for a tier that keeps every enemy Skyrim placed, the kinds the enemies added to it are (dungeon-added.json, #10368). stays names the actors of a place that no tier swaps, each with why, and endChestLock on a place is its own end chest locks by tier, in place of the table's. holds is how many enemies the designer's list gives a place in each tier, its bosses with them, from and to; scripts/dev/Place-DungeonThings.py fills a tier to the middle of it. loot is what a place's own list pays by tier (game/gamemode/dungeon-loot.ts, A PLACE WITH PILES OF ITS OWN) (#9578). plainChests names a boss chest of Skyrim's that is not the place's end chest, with the plain base it takes in every tier and why (#9579). location is the place's own in the masters, whose every room with a door is one of the place's (#8635). endChest is a place's end chest that Skyrim stands outdoors: the chest, the room each copy keeps its own in and where it stands there (pos, and rot in radians), with why; the one outdoors is the lowest tier's and gets that tier's lock. quiet (Patrick, 6 Dec 2026: a few dungeons are made for stealth and escape): some of its enemies walk rounds, and none starts a fight before it sees or hears somebody (npc-server-runtime.ts, notices). solo (Patrick, 6 Dec 2026: a few tier 3 dungeons for lone wolves): the tiers of a place that take one person at a time (dungeon-entry.ts, soloTaken). endsAt names a room a door of the place joins and that is no part of it (a city's keep over the ruin), with why. notBoss names an actor Skyrim marks as a boss that is not the tier's, with why. stairs names a drop inside a room that a lever turns into steps, from and to, which the room's floor does not show (#10508).",
  "rest": {
    "about": "Patrick, 20 Dec 2026 (#9570): a dungeon is active for a while, then rests as a plain cave with no enemies and empty chests, and no door panel. activeMinutes: how long it stays active, counted only while nobody is inside. restMinutes: how long it rests at least, until its turn. leftMinutes: how long after the last person leaves a dungeon they did not clear it rests. Patrick picked these three times on 21 Dec 2026 at 8:31 PM (#9570). activeAtOnce (Patrick, 23 Dec 2026, and the number on 27 Dec, #10367): how many dungeons of tiers 1 to 4 are active at once, shared over the holds by how many each has, one each at least; a cleared one goes inactive and the next in its hold takes its turn. Read by game/gamemode/dungeon-rest.ts.",
    "activeAtOnce": 30,
    "activeMinutes": 60,
    "restMinutes": 30,
    "leftMinutes": 5
  },
  "omens": {
    "about": "Patrick, 27 Dec 2026: each Sunday one active dungeon in each hold gets a change for a week, its end chest pays a little more and the traders talk about it, and staff can put a change on any dungeon. health: what share of its health each enemy keeps where there are twice as many. chestGold: how many times its gold the end chest pays, and chestThings: how many more things it holds. Read by game/gamemode/dungeon-omens.ts.",
    "health": 0.6,
    "chestGold": 1.25,
    "chestThings": 1
  },
  "roadside": {
    "about": "Patrick, 6 Dec 2026: beginners find something in somewhat hidden containers by the roads and the cities too, not only in dungeons. Each is one Skyrim stands outdoors with nobody hostile near it, unlocked or with a Novice or Apprentice lock. It pays each character a tier 1 chest once, and uses none of their tier 1 runs (dungeon-loot.ts, onRoadside). where is for people who read this file.",
    "containers": {
      "365d6:skyrim.esm": "near Brinewater Grotto, outside Solitude",
      "c76c6:skyrim.esm": "on the shore by Dawnstar",
      "c76b3:skyrim.esm": "on the slopes above Dawnstar",
      "e93eb:skyrim.esm": "by the Abandoned Prison, in Eastmarch",
      "fcb27:skyrim.esm": "in the pass near Fort Neugrad",
      "99782:skyrim.esm": "by the road east of Falkreath",
      "3e8a7:skyrim.esm": "by the road near Lost Valley Redoubt",
      "993fb:skyrim.esm": "by the road near Halldir's Cairn",
      "993a6:skyrim.esm": "in the woods north of Falkreath",
      "643e1:skyrim.esm": "in the woods by Lakeview Manor",
      "9790c:skyrim.esm": "near Bonechill Passage",
      "99535:skyrim.esm": "by the road between Falkreath and Riverwood",
      "231b8:skyrim.esm": "by the East Empire warehouse, under Solitude",
      "d95e8:skyrim.esm": "near Chillwind Depths",
      "60a8f:skyrim.esm": "by the road near Labyrinthian",
      "60a57:skyrim.esm": "above the road near Labyrinthian",
      "613f6:skyrim.esm": "by the road into Labyrinthian",
      "61430:skyrim.esm": "on the rocks by Labyrinthian",
      "6cd44:skyrim.esm": "near Ironbind Barrow",
      "10e7d6:skyrim.esm": "by the road near Kolskeggr Mine",
      "45a3d:skyrim.esm": "near Purewater Run, by Markarth",
      "106900:skyrim.esm": "by the road near Old Hroldan",
      "c260a:skyrim.esm": "in the marsh by Morthal",
      "1068ed:skyrim.esm": "in the west of the plains of Whiterun",
      "cd6df:skyrim.esm": "near Anga's Mill",
      "a7362:skyrim.esm": "near Hillgrund's Tomb",
      "476cc:skyrim.esm": "by Treva's Watch",
      "4e1f4:skyrim.esm": "by the river at Treva's Watch",
      "10689f:skyrim.esm": "near Stendarr's Beacon",
      "8a81c:skyrim.esm": "by the road near Fort Greenwall",
      "10e7ad:skyrim.esm": "near Angarvunde",
      "cf306:skyrim.esm": "by the road south of Riften",
      "6b4be:skyrim.esm": "on the arch over the bay at Solitude",
      "988da:skyrim.esm": "by the road into Solitude",
      "ef53b:skyrim.esm": "by the road near Fort Greymoor",
      "10e7d0:skyrim.esm": "near Whitewatch Tower",
      "10e5b9:skyrim.esm": "under the walls of Whiterun",
      "dc579:skyrim.esm": "near Battle-Born Farm",
      "db5a6:skyrim.esm": "by the road in the west of the plains of Whiterun",
      "10e7cf:skyrim.esm": "by the road near Brittleshin Pass",
      "f18d6:skyrim.esm": "by the road near Loreius Farm",
      "c740c:skyrim.esm": "near Greenspring Hollow",
      "10e77b:skyrim.esm": "by the road near Barleydark Farm",
      "73fd3:skyrim.esm": "by the road west of Anga's Mill",
      "ecabe:skyrim.esm": "near Mixwater Mill"
    }
  },
  "copyIds": {
    "first": "200000",
    "step": "4000"
  },
  "enemies": {
    "about": "Who stands in each tier (#8854, Patrick's answers A on q-dungeon-01-enemies and q-dungeon-05-bosses, 13 Dec 2026, and his word that the designer's Bleak Falls Barrow tables are \"a template for all the dungeons\"). The template: tier 1 holds only the weakest kind (skeletons, one hit), tier 2 the place's own kind beside it with that kind's lord as the boss, tiers 3 and 4 a rival kind as well, led by the rival's leader. Each actor of a room is read by its base's editor id: the first pattern of kinds that matches names its kind, and people matches who is left as they are (the dead, the people of a quest); the NPC catalogue cuts every named one of those people in every tier, copies included, as it does in Skyrim's own place, so nobody Patrick did not ask for stands in any tier (his word on q-9587-dimhollow, 22 Dec 2026). An actor of a kind its tier does not hold takes a kind the tier holds, in turn, keeping its role (melee1h, melee2h, missile, magic, read from its editor id by roles) and, where the kind has one, its ambush. The actor Skyrim marks as a room's boss takes the tier's boss. A boss row's species is the one creature its boss may draw, where its base is a leveled list that draws others too: the draugr lords' list also draws dragon priests (scripts/dev/Build-NpcPopulation.py, dungeon_boss_kinds). A place whose boss Skyrim does not mark names it as bossRef, and in each tier with a boss it is marked and takes the tier's boss the same way. An actor no pattern names stops the build. A place carrying design follows the designer's own list for it (the hold lists of 15 to 17 Dec 2026, #9582 to #9585), which can put more than one kind in tier 1; where the list gives one set of kinds for several tiers, tier 1 holds the weakest of them, tier 2 adds the place's own kind and tiers 3 and up hold them all. A base with no plugin after it is one of the server's own people, by its editor id in dungeon-people.json (#9578). with, on a boss row, names the bosses that stand beside the first; the end chest waits for them all.",
    "people": "^TreasCorpse|Corpse|Adventurer|Prisoner|^MS13Arvel$|^DA03Barbas$|^Rhorlak$|^dunFolgunthurDaynas$|^Urwa$|^MS05_dunDeadMensRespite_Svaknir$|^EncWolfDead$|^Enc(Elk|Deer|Hare)$|^DA05|^MG07Dog$|^DLC1Serana$|^DLC1VigilantAdalvald$|^MS08|^Orthorn$|^MG03Caller$|^MQ103|^dunKorvanjund|^Anska$|^DBInitiate|^DBTortureVictim|Mannequin|^Enc(Goat|Chicken|Dog)|^VerenDuleri|^Thorek|^DBContractMaluril$|^AmaundMotierre$|^Rexus$|^dunVolunruudGenealogist$|^IsabelleRolaine$|^DA02Champion$|^dunHalldirsDeadBandit|^(Swanhvir|Jesper|TeebaEi|GesturRockbreaker)$|^dunSouthfringe(SelveniNethri|PetFox)$|^dunMossMotherHunter|^dunRannLvlWarlockAssistant$|^dunFellglowJailor$|^DLC1LvlDawnguard|^Enc(Elk|Deer)(Female|Male)$|^dunAnsilvundLuahAlSkaven$|^dunCragslane(Butcher|Bartender)$|^GavrosPlinius$|^Nerien$|^MG02Nerien$|^ParatusDecimius$|^Linwe$|^dunBrokenOarHargar$|^ThoraldGrayMane$|^dunSteepfallBurrowHunter$|^dunAlftand(Endrast|Jdarr|Jzhar|SullaTrebatius|Umana|Valie|YagGraGortwog)$|^dunFrostflowAbyss(Mani|Ramati|Sudi)$|^Rahd$|^dunNchuand(Erj|Krag|Staubs|Stromm)$|^DLC1Gelebor$|^dunAngarvundeMedresiDran$|^(Breya|Drennen|FromDeepestFathomsVision|WatchesTheRoots)$|^dunDarklight(Illia|DeadWitch)$|^dunHagsEndSacrifice$|^WyndeliusGatharian$|^DA11|^EncHorse|^LvlDeer$|^LvlAnimalCanyonPrey$|^DLC1dunRedwaterDen|^DLC1DunRuunvald(Moric|Volk)$|^DLC2(Ildari|Niyya|MerilarRendas|ServosRendas|RREsmondTyne)$|^JyrikGauldurson$",
    "kinds": {
      "imperial-renegade": "^ThornswoodImperialRenegade",
      "mercenary": "^ThornswoodRenegadeMercenary",
      "imperial-deserter": "^ThornswoodImperialDeserter",
      "imperial-defector": "^ThornswoodImperialDefector",
      "legion": "^ThornswoodLegion",
      "stormcloak": "^ThornswoodStormcloak",
      "mythic-dawn": "^ThornswoodMythicDawn",
      "boethian": "^ThornswoodBoethiah",
      "assassin": "^ThornswoodRogueAssassin|^dunHagsEnd_DBAssassin$",
      "thalmor": "^ThornswoodThalmorJusticiar|^ThornswoodThalmorCommander$",
      "thalmor-agent": "^ThornswoodThalmorAgent",
      "dremora": "^ThornswoodDremora",
      "named-dremora": "dremora",
      "sanctuary-guardian": "BrotherhoodSentry",
      "halldir": "^dunHalldirsBoss",
      "volunruud-boss": "^DunVolunruudBoss",
      "southfringe-warlock": "^dunSouthfringe(Boss|Spellsword)$",
      "vaermina": "VaerminaDevotee",
      "dwarven": "dwarven|DweAutomaton",
      "mudcrab": "mudcrab",
      "horker": "horker",
      "atronach": "atronach|familiar",
      "draugr": "draugr|^dunGeirmundSigdis$|^dunFolgunthur_MikrulGauldurson$|^dunRagSaerek$|^dunRagnTorsten$",
      "skeleton": "skeleton",
      "bandit": "bandit|^dunFrostmereCryptBridgeGuard$|Blackblood|DogfightCrowd|^EncTGSummerset",
      "falmer": "falmer",
      "chaurus": "chaurus",
      "spider": "spider",
      "skeever": "skeever",
      "troll": "troll",
      "vampire": "vampire|DeathHound|Gargoyle",
      "forsworn": "forsworn",
      "hagraven": "hagraven",
      "ghost": "ghost",
      "warlock": "warlock|necro|magi",
      "silverhand": "silverhand",
      "orc": "orc|^dunCrackedTuskGhunzul$",
      "wolf": "wolf|AnimalForestPredator",
      "bear": "bear",
      "sabrecat": "sabrecat|AnimalMountainSnowPredator",
      "wisp": "wisp",
      "icewraith": "icewraith",
      "dragon": "^dunLabyrinthianUndeadDragon$",
      "deserter-studded": "^ThornswoodDeserterStudded",
      "deserter-scaled": "^ThornswoodDeserterScaled",
      "deserter-steel": "^ThornswoodDeserterSteel",
      "deserter-leather": "^ThornswoodDeserterLeather",
      "deserter-carved": "^ThornswoodDeserterCarved",
      "timber-wolf": "^EncWolf_Indoor$",
      "spriggan": "spriggan",
      "feral-werewolf": "^ThornswoodFeralWerewolf$",
      "frost-troll": "trollfrost",
      "brown-bear": "^EncBear$",
      "cave-bear": "bearcave",
      "thalmor-guard": "^MS09Lvl",
      "riekling": "riekling",
      "ash-spawn": "ashspawn",
      "witch": "witch",
      "cultist": "cultist",
      "morag-tong": "MoragTong",
      "dragon-priest": "dragonpriest|^dunRagnOtar$|^dunValthumeHevnoraak$|^DLC2Acolyte",
      "boar": "boar",
      "vigilant": "^DLC1DunRuunvaldVig",
      "husky": "^DLC1RuunvaldHusky$",
      "afflicted": "Afflicted",
      "giant": "^EncGiant|^DA06GiantBoss$"
    },
    "roles": {
      "missile": "missile|archer",
      "magic": "warlock|wizard|mage|magic|shaman|conjurer|spellsword",
      "melee2h": "2h|berserker",
      "ambush": "ambush"
    },
    "bases": {
      "skeleton": {
        "word": "skeletons",
        "melee1h": "2d1de:Skyrim.esm",
        "melee2h": "2d1e0:Skyrim.esm",
        "missile": "2d1fc:Skyrim.esm",
        "magic": "2d1fd:Skyrim.esm",
        "ambush": {
          "melee1h": "524e5:Skyrim.esm",
          "melee2h": "52543:Skyrim.esm",
          "missile": "da07b:Skyrim.esm",
          "magic": "da06b:Skyrim.esm"
        }
      },
      "draugr": {
        "word": "draugr",
        "melee1h": "55953:Skyrim.esm",
        "melee2h": "1e7ad:Skyrim.esm",
        "missile": "a6851:Skyrim.esm",
        "magic": "1e7ac:Skyrim.esm",
        "ambush": {
          "melee1h": "567c8:Skyrim.esm",
          "melee2h": "4a04e:Skyrim.esm",
          "missile": "a6850:Skyrim.esm",
          "magic": "6f83e:Skyrim.esm"
        }
      },
      "bandit": {
        "word": "bandits",
        "melee1h": "3decb:Skyrim.esm",
        "melee2h": "3decc:Skyrim.esm",
        "missile": "1e79e:Skyrim.esm",
        "magic": "1e79f:Skyrim.esm"
      },
      "skeever": {
        "word": "skeevers",
        "melee1h": "23ab7:Skyrim.esm",
        "melee2h": "23ab7:Skyrim.esm",
        "missile": "23ab7:Skyrim.esm",
        "magic": "23ab7:Skyrim.esm"
      },
      "spider": {
        "word": "frostbite spiders",
        "melee1h": "41fb5:Skyrim.esm",
        "melee2h": "41fb5:Skyrim.esm",
        "missile": "41fb5:Skyrim.esm",
        "magic": "41fb5:Skyrim.esm"
      },
      "falmer": {
        "word": "Falmer",
        "melee1h": "1e7b2:Skyrim.esm",
        "melee2h": "1e7b2:Skyrim.esm",
        "missile": "1e7b3:Skyrim.esm",
        "magic": "1e7b4:Skyrim.esm",
        "ambush": {
          "melee1h": "bdfae:Skyrim.esm",
          "melee2h": "bdfae:Skyrim.esm",
          "missile": "76249:Skyrim.esm",
          "magic": "f5610:Skyrim.esm"
        }
      },
      "vampire": {
        "word": "vampires",
        "melee1h": "2ed6e:Skyrim.esm",
        "melee2h": "2ed6e:Skyrim.esm",
        "missile": "2eedc:Skyrim.esm",
        "magic": "2f9e1:Skyrim.esm"
      },
      "forsworn": {
        "word": "Forsworn",
        "melee1h": "1e7b5:Skyrim.esm",
        "melee2h": "3e085:Skyrim.esm",
        "missile": "1e7b7:Skyrim.esm",
        "magic": "1e7b8:Skyrim.esm",
        "ambush": {
          "melee1h": "9ff74:Skyrim.esm",
          "melee2h": "a064c:Skyrim.esm",
          "missile": "9ff83:Skyrim.esm",
          "magic": "9ff88:Skyrim.esm"
        }
      },
      "ghost": {
        "word": "ghosts",
        "melee1h": "9cb62:Skyrim.esm",
        "melee2h": "9cb62:Skyrim.esm",
        "missile": "e77da:Skyrim.esm",
        "magic": "e77da:Skyrim.esm"
      },
      "warlock": {
        "word": "warlocks",
        "melee1h": "1e7c9:Skyrim.esm",
        "melee2h": "1e7c9:Skyrim.esm",
        "missile": "1e7cd:Skyrim.esm",
        "magic": "1e7c9:Skyrim.esm"
      },
      "troll": {
        "word": "trolls",
        "melee1h": "23aba:Skyrim.esm",
        "melee2h": "23aba:Skyrim.esm",
        "missile": "23aba:Skyrim.esm",
        "magic": "23aba:Skyrim.esm"
      },
      "silverhand": {
        "word": "Silver Hand",
        "melee1h": "2ab87:Skyrim.esm",
        "melee2h": "2ab89:Skyrim.esm",
        "missile": "2ab88:Skyrim.esm",
        "magic": "2ab88:Skyrim.esm",
        "ambush": {
          "melee1h": "108bbc:Skyrim.esm",
          "melee2h": "108bbe:Skyrim.esm",
          "missile": "108bbd:Skyrim.esm",
          "magic": "108bbd:Skyrim.esm"
        }
      },
      "orc": {
        "word": "orcs",
        "melee1h": "1e7bb:Skyrim.esm",
        "melee2h": "1e7bb:Skyrim.esm",
        "missile": "1e7bc:Skyrim.esm",
        "magic": "1e7bd:Skyrim.esm"
      },
      "wolf": {
        "word": "wolves",
        "melee1h": "23abf:Skyrim.esm",
        "melee2h": "23abf:Skyrim.esm",
        "missile": "23abf:Skyrim.esm",
        "magic": "23abf:Skyrim.esm"
      },
      "bear": {
        "word": "snow bears",
        "melee1h": "23a8c:Skyrim.esm",
        "melee2h": "23a8c:Skyrim.esm",
        "missile": "23a8c:Skyrim.esm",
        "magic": "23a8c:Skyrim.esm"
      },
      "sabrecat": {
        "word": "snow sabre cats",
        "melee1h": "23ab6:Skyrim.esm",
        "melee2h": "23ab6:Skyrim.esm",
        "missile": "23ab6:Skyrim.esm",
        "magic": "23ab6:Skyrim.esm"
      },
      "wisp": {
        "word": "wisps",
        "melee1h": "2c3c7:Skyrim.esm",
        "melee2h": "2c3c7:Skyrim.esm",
        "missile": "2c3c7:Skyrim.esm",
        "magic": "2c3c7:Skyrim.esm"
      },
      "icewraith": {
        "word": "ice wraiths",
        "melee1h": "23ab3:Skyrim.esm",
        "melee2h": "23ab3:Skyrim.esm",
        "missile": "23ab3:Skyrim.esm",
        "magic": "23ab3:Skyrim.esm",
        "ambush": {
          "melee1h": "84095:Skyrim.esm",
          "melee2h": "84095:Skyrim.esm",
          "missile": "84095:Skyrim.esm",
          "magic": "84095:Skyrim.esm"
        }
      },
      "dragon": {
        "word": "skeletal dragons",
        "melee1h": "9192c:Skyrim.esm",
        "melee2h": "9192c:Skyrim.esm",
        "missile": "9192c:Skyrim.esm",
        "magic": "9192c:Skyrim.esm"
      },
      "deserter-studded": {
        "word": "Skyrim Army deserters",
        "melee1h": "ThornswoodDeserterStuddedMelee1H",
        "melee2h": "ThornswoodDeserterStuddedMelee2H",
        "missile": "ThornswoodDeserterStuddedMissile",
        "magic": "ThornswoodDeserterStuddedMelee1H"
      },
      "deserter-scaled": {
        "word": "Skyrim Army deserters",
        "melee1h": "ThornswoodDeserterScaledMelee1H",
        "melee2h": "ThornswoodDeserterScaledMelee2H",
        "missile": "ThornswoodDeserterScaledMissile",
        "magic": "ThornswoodDeserterScaledMelee1H"
      },
      "deserter-steel": {
        "word": "Skyrim Army deserters",
        "melee1h": "ThornswoodDeserterSteelMelee1H",
        "melee2h": "ThornswoodDeserterSteelMelee2H",
        "missile": "ThornswoodDeserterSteelMissile",
        "magic": "ThornswoodDeserterSteelMelee1H"
      },
      "deserter-leather": {
        "word": "Skyrim Army deserters",
        "melee1h": "ThornswoodDeserterLeatherMelee1H",
        "melee2h": "ThornswoodDeserterLeatherMelee2H",
        "missile": "ThornswoodDeserterLeatherMissile",
        "magic": "ThornswoodDeserterLeatherMelee1H"
      },
      "deserter-carved": {
        "word": "Skyrim Army deserters",
        "melee1h": "ThornswoodDeserterCarvedMelee1H",
        "melee2h": "ThornswoodDeserterCarvedMelee2H",
        "missile": "ThornswoodDeserterCarvedMissile",
        "magic": "ThornswoodDeserterCarvedMelee1H"
      },
      "timber-wolf": {
        "word": "wolves",
        "melee1h": "10f2a2:Skyrim.esm",
        "melee2h": "10f2a2:Skyrim.esm",
        "missile": "10f2a2:Skyrim.esm",
        "magic": "10f2a2:Skyrim.esm"
      },
      "spriggan": {
        "word": "spriggans",
        "melee1h": "23ab9:Skyrim.esm",
        "melee2h": "23ab9:Skyrim.esm",
        "missile": "23ab9:Skyrim.esm",
        "magic": "23ab9:Skyrim.esm"
      },
      "feral-werewolf": {
        "word": "feral werewolves",
        "melee1h": "ThornswoodFeralWerewolf",
        "melee2h": "ThornswoodFeralWerewolf",
        "missile": "ThornswoodFeralWerewolf",
        "magic": "ThornswoodFeralWerewolf"
      },
      "imperial-renegade": {
        "word": "Imperial renegades",
        "melee1h": "ThornswoodImperialRenegadeMelee1H",
        "melee2h": "ThornswoodImperialRenegadeMelee2H",
        "missile": "ThornswoodImperialRenegadeMissile",
        "magic": "ThornswoodImperialRenegadeMelee1H"
      },
      "mercenary": {
        "word": "mercenaries",
        "melee1h": "ThornswoodRenegadeMercenaryMelee1H",
        "melee2h": "ThornswoodRenegadeMercenaryMelee2H",
        "missile": "ThornswoodRenegadeMercenaryMissile",
        "magic": "ThornswoodRenegadeMercenaryMelee1H"
      },
      "imperial-deserter": {
        "word": "Imperial deserters",
        "melee1h": "ThornswoodImperialDeserterMelee1H",
        "melee2h": "ThornswoodImperialDeserterMelee2H",
        "missile": "ThornswoodImperialDeserterMissile",
        "magic": "ThornswoodImperialDeserterMelee1H"
      },
      "imperial-defector": {
        "word": "Imperial defectors",
        "melee1h": "ThornswoodImperialDefectorMelee1H",
        "melee2h": "ThornswoodImperialDefectorMelee2H",
        "missile": "ThornswoodImperialDefectorMissile",
        "magic": "ThornswoodImperialDefectorMelee1H"
      },
      "legion": {
        "word": "Imperial Legion soldiers",
        "melee1h": "ThornswoodLegionSoldierMelee1H",
        "melee2h": "ThornswoodLegionSoldierMelee2H",
        "missile": "ThornswoodLegionSoldierMissile",
        "magic": "ThornswoodLegionSoldierMelee1H"
      },
      "stormcloak": {
        "word": "Stormcloak renegades",
        "melee1h": "ThornswoodStormcloakRenegadeMelee1H",
        "melee2h": "ThornswoodStormcloakRenegadeMelee2H",
        "missile": "ThornswoodStormcloakRenegadeMissile",
        "magic": "ThornswoodStormcloakRenegadeMelee1H"
      },
      "mythic-dawn": {
        "word": "Mythic Dawn cultists",
        "melee1h": "ThornswoodMythicDawnMelee1H",
        "melee2h": "ThornswoodMythicDawnMelee2H",
        "missile": "ThornswoodMythicDawnMissile",
        "magic": "ThornswoodMythicDawnMage"
      },
      "boethian": {
        "word": "Boethiah cultists",
        "melee1h": "ThornswoodBoethiahCultistMelee1H",
        "melee2h": "ThornswoodBoethiahCultistMelee2H",
        "missile": "ThornswoodBoethiahCultistMissile",
        "magic": "ThornswoodBoethiahCultistMage"
      },
      "assassin": {
        "word": "rogue assassins",
        "melee1h": "ThornswoodRogueAssassinMelee1H",
        "melee2h": "ThornswoodRogueAssassinMelee2H",
        "missile": "ThornswoodRogueAssassinMissile",
        "magic": "ThornswoodRogueAssassinMelee1H"
      },
      "thalmor": {
        "word": "Thalmor Justiciars",
        "melee1h": "ThornswoodThalmorJusticiarMelee1H",
        "melee2h": "ThornswoodThalmorJusticiarMelee1H",
        "missile": "ThornswoodThalmorJusticiarMissile",
        "magic": "ThornswoodThalmorJusticiarMage"
      },
      "thalmor-agent": {
        "word": "Thalmor agents",
        "melee1h": "ThornswoodThalmorAgentMelee1H",
        "melee2h": "ThornswoodThalmorAgentMelee1H",
        "missile": "ThornswoodThalmorAgentMissile",
        "magic": "ThornswoodThalmorAgentMage"
      },
      "dremora": {
        "word": "Dremora",
        "melee1h": "ThornswoodDremoraMelee",
        "melee2h": "ThornswoodDremoraMelee",
        "missile": "ThornswoodDremoraMissile",
        "magic": "ThornswoodDremoraWarlock"
      },
      "vaermina": {
        "word": "Vaermina cultists",
        "melee1h": "9ddcd:Skyrim.esm",
        "melee2h": "9ddcd:Skyrim.esm",
        "missile": "9ddcd:Skyrim.esm",
        "magic": "9ddcd:Skyrim.esm",
        "ambush": {
          "melee1h": "9ddd2:Skyrim.esm",
          "melee2h": "9ddd2:Skyrim.esm",
          "missile": "9ddd2:Skyrim.esm",
          "magic": "9ddd2:Skyrim.esm"
        }
      },
      "dwarven": {
        "word": "Dwarven automatons",
        "melee1h": "10ec92:Skyrim.esm",
        "melee2h": "10ec92:Skyrim.esm",
        "missile": "10ec91:Skyrim.esm",
        "magic": "10ec91:Skyrim.esm",
        "ambush": {
          "melee1h": "10ee51:Skyrim.esm",
          "melee2h": "10ee51:Skyrim.esm",
          "missile": "10ee4d:Skyrim.esm",
          "magic": "10ee4d:Skyrim.esm"
        }
      },
      "chaurus": {
        "word": "chaurus",
        "melee1h": "1fa28:Skyrim.esm",
        "melee2h": "1fa28:Skyrim.esm",
        "missile": "1fa28:Skyrim.esm",
        "magic": "1fa28:Skyrim.esm"
      },
      "mudcrab": {
        "word": "mudcrabs",
        "melee1h": "8cacc:Skyrim.esm",
        "melee2h": "8cacc:Skyrim.esm",
        "missile": "8cacc:Skyrim.esm",
        "magic": "8cacc:Skyrim.esm"
      },
      "horker": {
        "word": "horkers",
        "melee1h": "23ab1:Skyrim.esm",
        "melee2h": "23ab1:Skyrim.esm",
        "missile": "23ab1:Skyrim.esm",
        "magic": "23ab1:Skyrim.esm"
      },
      "atronach": {
        "word": "flame atronachs",
        "melee1h": "23aa6:Skyrim.esm",
        "melee2h": "23aa6:Skyrim.esm",
        "missile": "23aa6:Skyrim.esm",
        "magic": "23aa6:Skyrim.esm"
      },
      "frost-troll": {
        "word": "frost trolls",
        "melee1h": "23abb:Skyrim.esm",
        "melee2h": "23abb:Skyrim.esm",
        "missile": "23abb:Skyrim.esm",
        "magic": "23abb:Skyrim.esm"
      },
      "brown-bear": {
        "word": "bears",
        "melee1h": "23a8a:Skyrim.esm",
        "melee2h": "23a8a:Skyrim.esm",
        "missile": "23a8a:Skyrim.esm",
        "magic": "23a8a:Skyrim.esm"
      },
      "cave-bear": {
        "word": "cave bears",
        "melee1h": "23a8b:Skyrim.esm",
        "melee2h": "23a8b:Skyrim.esm",
        "missile": "23a8b:Skyrim.esm",
        "magic": "23a8b:Skyrim.esm"
      },
      "riekling": {
        "word": "rieklings",
        "melee1h": "1b656:Dragonborn.esm",
        "melee2h": "1b656:Dragonborn.esm",
        "missile": "1b655:Dragonborn.esm",
        "magic": "1b655:Dragonborn.esm",
        "ambush": {
          "melee1h": "2973c:Dragonborn.esm",
          "melee2h": "2973c:Dragonborn.esm",
          "missile": "2974f:Dragonborn.esm",
          "magic": "2974f:Dragonborn.esm"
        }
      },
      "ash-spawn": {
        "word": "ash spawn",
        "melee1h": "1b63d:Dragonborn.esm",
        "melee2h": "322bc:Dragonborn.esm",
        "missile": "1c06d:Dragonborn.esm",
        "magic": "1c06d:Dragonborn.esm",
        "ambush": {
          "melee1h": "35e5f:Dragonborn.esm",
          "melee2h": "35e60:Dragonborn.esm",
          "missile": "35e5e:Dragonborn.esm",
          "magic": "35e5e:Dragonborn.esm"
        }
      },
      "witch": {
        "word": "witches",
        "melee1h": "74f9e:Skyrim.esm",
        "melee2h": "74f9e:Skyrim.esm",
        "missile": "74f9e:Skyrim.esm",
        "magic": "74f9e:Skyrim.esm"
      },
      "cultist": {
        "word": "cultists",
        "melee1h": "1ce00:Dragonborn.esm",
        "melee2h": "1ce00:Dragonborn.esm",
        "missile": "1ce00:Dragonborn.esm",
        "magic": "1ce00:Dragonborn.esm"
      },
      "morag-tong": {
        "word": "Morag Tong",
        "melee1h": "271c3:Dragonborn.esm",
        "melee2h": "271c3:Dragonborn.esm",
        "missile": "271c4:Dragonborn.esm",
        "magic": "271c4:Dragonborn.esm"
      }
    },
    "endChestLock": {
      "about": "The lock on the end chest of each tier (Patrick's answer A on q-dungeon-04-lock, 13 Dec 2026: \"a lockpick for the final chest\" from tier 2): Skyrim's lock levels, Novice 1, Apprentice 25, Adept 50, Expert 75. Tier 1 is 0, no lock: the template's tier 1 wins by opening the final chest, so a lock Skyrim puts on it comes off.",
      "1": 0,
      "2": 1,
      "3": 25,
      "4": 50,
      "5": 75
    }
  },
  "places": [
    {
      "name": "Redbelly Mine",
      "hold": "the Rift",
      "location": "1382e:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "1382e:Skyrim.esm"
      ],
      "waysIn": {
        "60c5f:Skyrim.esm": {
          "room": "1382e:Skyrim.esm",
          "pos": [
            1521.3955078125,
            -340.5740966796875,
            217.80494689941406
          ],
          "rot": [
            0.0,
            -0.0,
            -1.5707963705062866
          ]
        }
      },
      "copies": {
        "2": {
          "first": "200000",
          "cells": {
            "1382e:Skyrim.esm": "200000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "spider",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a giant frostbite spider",
          "base": "23aab:Skyrim.esm"
        }
      }
    },
    {
      "name": "Pinewatch",
      "hold": "Falkreath",
      "quiet": true,
      "location": "1928a:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "1522f:Skyrim.esm",
        "1f359:Skyrim.esm"
      ],
      "waysIn": {
        "15e65:Skyrim.esm": {
          "room": "1522f:Skyrim.esm",
          "pos": [
            -1542.009521484375,
            -445.98187255859375,
            624.0
          ],
          "rot": [
            0.0,
            0.0,
            -1.570786952972412
          ]
        }
      },
      "copies": {
        "2": {
          "first": "204000",
          "cells": {
            "1522f:Skyrim.esm": "204000:Thornswood-Content.esp",
            "1f359:Skyrim.esm": "204001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "bandit",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Folgunthur",
      "hold": "Hjaalmarch",
      "location": "19179:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "15280:Skyrim.esm",
        "ab531:Skyrim.esm"
      ],
      "waysIn": {
        "15dc9:Skyrim.esm": {
          "room": "15280:Skyrim.esm",
          "pos": [
            10830.5986328125,
            5827.40185546875,
            1296.0
          ],
          "rot": [
            0.0,
            -0.0,
            -0.7853981852531433
          ]
        }
      },
      "copies": {
        "2": {
          "first": "208000",
          "cells": {
            "15280:Skyrim.esm": "208000:Thornswood-Content.esp",
            "ab531:Skyrim.esm": "208001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "draugr",
          "skeleton"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        }
      }
    },
    {
      "name": "Chillwind Depths",
      "hold": "Hjaalmarch",
      "location": "19154:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "3e908:Skyrim.esm"
      ],
      "waysIn": {
        "15d7d:Skyrim.esm": {
          "room": "3e908:Skyrim.esm",
          "pos": [
            2216.749267578125,
            4959.0771484375,
            6305.5869140625
          ],
          "rot": [
            0.0,
            -0.0,
            -1.9499927759170532
          ]
        }
      },
      "copies": {
        "2": {
          "first": "20c000",
          "cells": {
            "3e908:Skyrim.esm": "20c000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "falmer",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a Falmer chief",
          "base": "3e082:Skyrim.esm",
          "ambush": "d6c20:Skyrim.esm"
        }
      }
    },
    {
      "name": "Harmugstahl",
      "hold": "the Reach",
      "location": "19194:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "5f536:Skyrim.esm"
      ],
      "waysIn": {
        "15e01:Skyrim.esm": {
          "room": "5f536:Skyrim.esm",
          "pos": [
            3022.411865234375,
            3143.60986328125,
            50.54911804199219
          ],
          "rot": [
            0.0,
            -0.0,
            -3.1415927410125732
          ]
        }
      },
      "copies": {
        "2": {
          "first": "210000",
          "cells": {
            "5f536:Skyrim.esm": "210000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "spider",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a warlock",
          "base": "e0ffe:Skyrim.esm",
          "ambush": "e221b:Skyrim.esm"
        }
      }
    },
    {
      "name": "Serpent's Bluff Redoubt",
      "hold": "Whiterun",
      "solo": [3],
      "location": "192c4:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "cells": [
        "151fa:Skyrim.esm"
      ],
      "waysIn": {
        "54b68:Skyrim.esm": {
          "room": "151fa:Skyrim.esm",
          "pos": [
            944.0,
            1408.0,
            477.987548828125
          ],
          "rot": [
            0.0,
            -0.0,
            1.408996820449829
          ]
        },
        "5ce60:Skyrim.esm": {
          "room": "151fa:Skyrim.esm",
          "pos": [
            1976.0,
            -1536.0,
            832.0
          ],
          "rot": [
            0.0,
            -0.0,
            -1.5707963705062866
          ]
        }
      },
      "copies": {
        "2": {
          "first": "214000",
          "cells": {
            "151fa:Skyrim.esm": "214000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "320000",
          "cells": {
            "151fa:Skyrim.esm": "320000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "324000",
          "cells": {
            "151fa:Skyrim.esm": "324000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "forsworn",
          "skeever"
        ],
        "3": [
          "ghost",
          "warlock"
        ],
        "4": [
          "warlock",
          "ghost"
        ]
      },
      "bosses": {
        "2": {
          "word": "a hagraven",
          "base": "23ab0:Skyrim.esm"
        },
        "3": {
          "word": "a hagraven",
          "base": "23ab0:Skyrim.esm"
        },
        "4": {
          "word": "a hagraven",
          "base": "23ab0:Skyrim.esm"
        }
      },
      "design": "The designer's hold list, #9582"
    },
    {
      "name": "Haemar's Shame",
      "hold": "Falkreath",
      "location": "1918f:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "216bb:Skyrim.esm",
        "15268:Skyrim.esm"
      ],
      "waysIn": {
        "52537:Skyrim.esm": {
          "room": "15268:Skyrim.esm",
          "pos": [
            4833.59375,
            1912.4342041015625,
            -197.6555633544922
          ],
          "rot": [
            0.0,
            -0.0,
            -1.5291998386383057
          ]
        },
        "5253e:Skyrim.esm": {
          "room": "216bb:Skyrim.esm",
          "pos": [
            1635.6455078125,
            -5952.63623046875,
            7167.77001953125
          ],
          "rot": [
            0.0,
            -0.0,
            -0.10000025480985641
          ]
        }
      },
      "copies": {
        "2": {
          "first": "218000",
          "cells": {
            "216bb:Skyrim.esm": "218000:Thornswood-Content.esp",
            "15268:Skyrim.esm": "218001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "vampire",
          "skeleton"
        ]
      },
      "bosses": {
        "2": {
          "word": "a master vampire",
          "base": "2f9e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Geirmund's Hall",
      "hold": "the Rift",
      "location": "19188:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "a5a71:Skyrim.esm"
      ],
      "waysIn": {
        "15de7:Skyrim.esm": {
          "room": "a5a71:Skyrim.esm",
          "pos": [
            -559.4869384765625,
            -368.5782165527344,
            469.62225341796875
          ],
          "rot": [
            -2.3841860183893004e-06,
            8.742288315488622e-08,
            1.4305115882962127e-06
          ]
        }
      },
      "copies": {
        "2": {
          "first": "21c000",
          "cells": {
            "a5a71:Skyrim.esm": "21c000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "220000",
          "cells": {
            "a5a71:Skyrim.esm": "220000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "draugr",
          "skeleton"
        ],
        "3": [
          "draugr",
          "skeleton",
          "bandit"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a bandit leader",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Kilkreath Ruins",
      "hold": "Haafingar",
      "location": "19260:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "4624f:Skyrim.esm",
        "27d1c:Skyrim.esm",
        "15255:Skyrim.esm"
      ],
      "waysIn": {
        "465a1:Skyrim.esm": {
          "room": "4624f:Skyrim.esm",
          "pos": [
            1311.9696044921875,
            -2848.054443359375,
            896.0
          ],
          "rot": [
            0.0,
            0.0,
            0.0
          ]
        },
        "26cfa:Skyrim.esm": {
          "room": "15255:Skyrim.esm",
          "pos": [
            9984.0,
            -4768.0,
            -642.0
          ],
          "rot": [
            0.0,
            0.0,
            -1.1920928955078125e-07
          ]
        },
        "27eef:Skyrim.esm": {
          "room": "15255:Skyrim.esm",
          "pos": [
            -1664.037353515625,
            6977.9765625,
            768.0
          ],
          "rot": [
            0.0,
            -0.0,
            -3.1415927410125732
          ]
        }
      },
      "copies": {
        "2": {
          "first": "224000",
          "cells": {
            "4624f:Skyrim.esm": "224000:Thornswood-Content.esp",
            "27d1c:Skyrim.esm": "224001:Thornswood-Content.esp",
            "15255:Skyrim.esm": "224002:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "228000",
          "cells": {
            "4624f:Skyrim.esm": "228000:Thornswood-Content.esp",
            "27d1c:Skyrim.esm": "228001:Thornswood-Content.esp",
            "15255:Skyrim.esm": "228002:Thornswood-Content.esp"
          }
        }
      },
      "endChest": {
        "ref": "f8b48:Skyrim.esm",
        "room": "27d1c:Skyrim.esm",
        "pos": [
          13190.0,
          2330.0,
          896.0
        ],
        "rot": [
          0.0,
          0.0,
          3.1415927410125732
        ],
        "why": "Skyrim stands Kilkreath's end chest outdoors, by the Ruins door, where no copy can hold it; each copy keeps its own in its Catacombs, on the floor beside Malkoran's pedestal, facing the hall (#8635)."
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "ghost",
          "skeleton"
        ],
        "3": [
          "ghost",
          "skeleton",
          "warlock"
        ]
      },
      "bossRef": "29d87:Skyrim.esm",
      "bosses": {
        "2": {
          "word": "Malkoran",
          "base": "9cb66:Skyrim.esm"
        },
        "3": {
          "word": "Malkoran",
          "base": "9cb66:Skyrim.esm"
        }
      }
    },
    {
      "name": "Bleak Falls Barrow",
      "hold": "Falkreath",
      "location": "18ee9:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "cells": [
        "371dd:Skyrim.esm",
        "371de:Skyrim.esm"
      ],
      "waysIn": {
        "15da5:Skyrim.esm": {
          "room": "371de:Skyrim.esm",
          "pos": [
            -7329.4384765625,
            978.8897705078125,
            573.1339111328125
          ],
          "rot": [
            0.0,
            -0.0,
            1.5707985162734985
          ]
        }
      },
      "copies": {
        "2": {
          "first": "22c000",
          "cells": {
            "371dd:Skyrim.esm": "22c000:Thornswood-Content.esp",
            "371de:Skyrim.esm": "22c001:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "230000",
          "cells": {
            "371dd:Skyrim.esm": "230000:Thornswood-Content.esp",
            "371de:Skyrim.esm": "230001:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "234000",
          "cells": {
            "371dd:Skyrim.esm": "234000:Thornswood-Content.esp",
            "371de:Skyrim.esm": "234001:Thornswood-Content.esp"
          }
        }
      },
      "waysOut": {
        "2893f:Skyrim.esm": {
          "room": "371dd:Skyrim.esm",
          "why": "The way out at the top, straight into the sanctum past the Golden Claw's door; a way out only, so no tier pick skips the claw (Patrick's answer A on 13 Dec 2026)."
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "draugr",
          "skeleton"
        ],
        "3": [
          "draugr",
          "skeleton",
          "bandit"
        ],
        "4": [
          "draugr",
          "skeleton",
          "bandit"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a bandit leader",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        },
        "4": {
          "word": "a bandit leader",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Labyrinthian",
      "hold": "Hjaalmarch",
      "location": "19262:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4,
        5
      ],
      "design": "The designer's hold list, #9583",
      "cells": [
        "83559:Skyrim.esm",
        "91872:Skyrim.esm",
        "1cdd9:Skyrim.esm"
      ],
      "waysIn": {
        "354cd:Skyrim.esm": {
          "room": "83559:Skyrim.esm",
          "pos": [
            -8592.34375,
            -4619.37939453125,
            452.0861511230469
          ],
          "rot": [
            0.0,
            -0.0,
            -0.008403871208429337
          ]
        }
      },
      "waysOut": {
        "22794:Skyrim.esm": {
          "room": "91872:Skyrim.esm",
          "tier": 5,
          "why": "The way back from the Tribune, Morokei's chamber, a worldspace every tier shares that only tier 5 reaches; it leads into tier 5's copy of the Thoroughfare, since as Skyrim has it, it would put a tier 5 party in tier 1, behind the door tier 1 keeps shut (#9541)."
        }
      },
      "copies": {
        "2": {
          "first": "2ec000",
          "cells": {
            "83559:Skyrim.esm": "2ec000:Thornswood-Content.esp",
            "91872:Skyrim.esm": "2ec001:Thornswood-Content.esp",
            "1cdd9:Skyrim.esm": "2ec002:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "2f0000",
          "cells": {
            "83559:Skyrim.esm": "2f0000:Thornswood-Content.esp",
            "91872:Skyrim.esm": "2f0001:Thornswood-Content.esp",
            "1cdd9:Skyrim.esm": "2f0002:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "2f4000",
          "cells": {
            "83559:Skyrim.esm": "2f4000:Thornswood-Content.esp",
            "91872:Skyrim.esm": "2f4001:Thornswood-Content.esp",
            "1cdd9:Skyrim.esm": "2f4002:Thornswood-Content.esp"
          }
        },
        "5": {
          "first": "2f8000",
          "cells": {
            "83559:Skyrim.esm": "2f8000:Thornswood-Content.esp",
            "91872:Skyrim.esm": "2f8001:Thornswood-Content.esp",
            "1cdd9:Skyrim.esm": "2f8002:Thornswood-Content.esp"
          },
          "shared": {
            "21edb:Skyrim.esm": {
              "why": "The Tribune, Morokei's chamber: a worldspace only tier 5 gets into (doorsFor and lockedOutside), so it is tier 5's own, with a boss and the end chest (Patrick's answer A on the tenth dungeon question, 13 Dec 2026, #9540).",
              "bossRef": "86cf4:Skyrim.esm",
              "bossChest": {
                "ref": "ca310:Skyrim.esm",
                "base": "20671:Skyrim.esm",
                "why": "The chest behind Morokei is Labyrinthian's end chest. Skyrim gives it a boss chest's base and no mark."
              }
            }
          }
        }
      },
      "bosses": {
        "5": {
          "word": "a dragon priest",
          "base": "2025c:Skyrim.esm",
          "species": "dragonpriest"
        }
      },
      "enemies": {
        "1": [
          "skeleton",
          "draugr"
        ],
        "2": [
          "draugr",
          "skeleton",
          "spider",
          "ghost"
        ],
        "3": [
          "draugr",
          "skeleton",
          "ghost",
          "warlock",
          "spider",
          "troll"
        ],
        "4": [
          "draugr",
          "skeleton",
          "ghost",
          "warlock",
          "spider",
          "troll",
          "wisp"
        ],
        "5": [
          "draugr",
          "skeleton",
          "skeever",
          "troll",
          "warlock",
          "wisp",
          "dragon"
        ]
      },
      "takenOut": {
        "f496a:Skyrim.esm": "The ward before Morokei's chamber in the Tribune (MG07LabyrinthianMorokeiBarrier, with the six collision markers it is the enable parent of), which only a quest of Skyrim's drops; taken out so tier 5 can reach Morokei and the chest behind him (Patrick's answer A on 13 Dec 2026, #8854).",
        "f498c:Skyrim.esm": "The sealed door before Labyrinthian's front door (NorLabyrinthianActivatedDoor01), which only the College quest's ritual takes away; taken out with the front door opened (#9541)."
      },
      "opened": {
        "354cd:Skyrim.esm": "Labyrinthian's front door, its only way in from Tamriel: Skyrim keeps it switched off and locked with no key until the College quest's ritual takes away the sealed door before it, so nobody could get in (#9541)."
      },
      "doorsFor": {
        "93356:Skyrim.esm": {
          "tiers": [
            5
          ],
          "why": "The Thoroughfare's door into the Tribune, Morokei's chamber: a worldspace, which no copy takes, so every tier shares it, and only tier 5 may reach it (Patrick's answer C on q-9583-labyrinthian-tiers, 20 Dec 2026)."
        }
      },
      "lockedOutside": {
        "1e488:Skyrim.esm": "The trapdoor from Tamriel into the Tribune, the back way to Morokei's chamber, shut so no tier below 5 walks around its door (Patrick's answer C on q-9583-labyrinthian-tiers, 20 Dec 2026). Leaving the Tribune by it still works: a teleport does not check the lock of the door it lands at."
      }
    },
    {
      "name": "Ysgramor's Tomb",
      "hold": "Winterhold",
      "location": "19265:Skyrim.esm",
      "tiers": [
        5
      ],
      "cells": [
        "15254:Skyrim.esm"
      ],
      "copies": {},
      "bosses": {
        "5": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        }
      },
      "joins": {
        "5": [
          "draugr",
          "spider"
        ]
      }
    },
    {
      "name": "Snow Veil Sanctum",
      "hold": "Winterhold",
      "location": "192af:Skyrim.esm",
      "tiers": [
        5
      ],
      "cells": [
        "15208:Skyrim.esm",
        "25e24:Skyrim.esm"
      ],
      "copies": {},
      "joins": {
        "5": [
          "draugr"
        ]
      }
    },
    {
      "name": "Raldbthar",
      "hold": "the Pale",
      "location": "90576:Skyrim.esm",
      "tiers": [
        5
      ],
      "cells": [
        "15257:Skyrim.esm",
        "78124:Skyrim.esm"
      ],
      "copies": {},
      "joins": {
        "5": [
          "falmer",
          "bandit"
        ]
      }
    },
    {
      "name": "Mzinchaleft",
      "hold": "Hjaalmarch",
      "design": "The designer's hold list, #9583",
      "location": "19280:Skyrim.esm",
      "tiers": [
        2,
        3,
        4,
        5
      ],
      "cells": [
        "1523d:Skyrim.esm",
        "be46a:Skyrim.esm",
        "58663:Skyrim.esm"
      ],
      "waysIn": {
        "15e51:Skyrim.esm": {
          "room": "1523d:Skyrim.esm",
          "pos": [
            261.5511779785156,
            -1025.77783203125,
            0.0
          ],
          "rot": [
            0.0,
            -0.0,
            1.7484555314695172e-07
          ]
        }
      },
      "waysOut": {
        "58e24:Skyrim.esm": {
          "room": "58663:Skyrim.esm",
          "why": "the lift from Blackreach, which comes up beside the end chest; inside, it leads down to Blackreach"
        },
        "bfef6:Skyrim.esm": {
          "room": "58663:Skyrim.esm",
          "why": "the lift from the hillside, which comes down beside the end chest; inside, it leads up and out"
        }
      },
      "copies": {
        "3": {
          "first": "374000",
          "cells": {
            "1523d:Skyrim.esm": "374000:Thornswood-Content.esp",
            "be46a:Skyrim.esm": "374001:Thornswood-Content.esp",
            "58663:Skyrim.esm": "374002:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "378000",
          "cells": {
            "1523d:Skyrim.esm": "378000:Thornswood-Content.esp",
            "be46a:Skyrim.esm": "378001:Thornswood-Content.esp",
            "58663:Skyrim.esm": "378002:Thornswood-Content.esp"
          }
        },
        "5": {
          "first": "37c000",
          "cells": {
            "1523d:Skyrim.esm": "37c000:Thornswood-Content.esp",
            "be46a:Skyrim.esm": "37c001:Thornswood-Content.esp",
            "58663:Skyrim.esm": "37c002:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "2": [
          "bandit"
        ],
        "3": [
          "warlock",
          "skeleton",
          "ghost"
        ],
        "4": [
          "falmer",
          "dwarven",
          "chaurus"
        ],
        "5": [
          "falmer",
          "bandit",
          "dwarven",
          "chaurus"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        },
        "3": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        },
        "4": {
          "word": "a Dwarven centurion",
          "base": "10fce6:Skyrim.esm",
          "ambush": "10fce7:Skyrim.esm"
        }
      },
      "plainChests": {
        "172b4:Skyrim.esm": {
          "base": "2069a:Skyrim.esm",
          "why": "A chest near the front of the ruin. The end chest is the one beside the centurion, in the last room."
        },
        "bfd61:Skyrim.esm": {
          "base": "20659:Skyrim.esm",
          "why": "The Falmer's chest halfway down. The end chest is the one beside the centurion, in the last room."
        }
      }
    },
    {
      "name": "Dead Men's Respite",
      "hold": "Hjaalmarch",
      "location": "19161:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4,
        5
      ],
      "design": "The designer's hold list, #9583",
      "cells": [
        "1529d:Skyrim.esm"
      ],
      "waysIn": {
        "62ed6:Skyrim.esm": {
          "room": "1529d:Skyrim.esm",
          "pos": [
            -2671.998291015625,
            10670.3876953125,
            13.146208763122559
          ],
          "rot": [
            0.0,
            -0.0,
            -3.1207947731018066
          ]
        }
      },
      "copies": {
        "2": {
          "first": "280000",
          "cells": {
            "1529d:Skyrim.esm": "280000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "284000",
          "cells": {
            "1529d:Skyrim.esm": "284000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "288000",
          "cells": {
            "1529d:Skyrim.esm": "288000:Thornswood-Content.esp"
          }
        },
        "5": {
          "first": "318000",
          "cells": {
            "1529d:Skyrim.esm": "318000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton",
          "draugr"
        ],
        "2": [
          "skeleton",
          "draugr",
          "spider"
        ],
        "3": [
          "skeleton",
          "draugr",
          "spider",
          "ghost"
        ],
        "4": [
          "skeleton",
          "draugr",
          "spider",
          "warlock",
          "ghost"
        ],
        "5": [
          "draugr",
          "spider",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "4": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        }
      }
    },
    {
      "name": "Dimhollow Crypt",
      "hold": "the Pale",
      "location": "4ee8:Dawnguard.esm",
      "tiers": [
        1,
        2,
        3,
        4,
        5
      ],
      "design": "The designer's hold list, #9584",
      "cells": [
        "eb7:Dawnguard.esm",
        "eb8:Dawnguard.esm"
      ],
      "waysIn": {
        "2f6e:Dawnguard.esm": {
          "room": "eb8:Dawnguard.esm",
          "pos": [
            -403.8045654296875,
            27.83769989013672,
            6.589704513549805
          ],
          "rot": [
            0.0,
            -0.0,
            1.7331911325454712
          ]
        },
        "2f72:Dawnguard.esm": {
          "room": "eb7:Dawnguard.esm",
          "pos": [
            9941.1103515625,
            10996.537109375,
            1113.6925048828125
          ],
          "rot": [
            0.0,
            -0.0,
            2.983187675476074
          ]
        }
      },
      "copies": {
        "2": {
          "first": "30c000",
          "cells": {
            "eb7:Dawnguard.esm": "30c000:Thornswood-Content.esp",
            "eb8:Dawnguard.esm": "30c001:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "310000",
          "cells": {
            "eb7:Dawnguard.esm": "310000:Thornswood-Content.esp",
            "eb8:Dawnguard.esm": "310001:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "314000",
          "cells": {
            "eb7:Dawnguard.esm": "314000:Thornswood-Content.esp",
            "eb8:Dawnguard.esm": "314001:Thornswood-Content.esp"
          }
        },
        "5": {
          "first": "31c000",
          "cells": {
            "eb7:Dawnguard.esm": "31c000:Thornswood-Content.esp",
            "eb8:Dawnguard.esm": "31c001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "vampire",
          "skeleton"
        ],
        "2": [
          "vampire",
          "skeleton",
          "draugr"
        ],
        "3": [
          "vampire",
          "skeleton",
          "draugr",
          "spider"
        ],
        "4": [
          "vampire",
          "skeleton",
          "draugr",
          "spider",
          "sabrecat"
        ],
        "5": [
          "vampire",
          "skeleton",
          "draugr",
          "spider",
          "sabrecat"
        ]
      },
      "bosses": {
        "2": {
          "word": "a master vampire",
          "base": "2f9e2:Skyrim.esm"
        },
        "3": {
          "word": "a master vampire",
          "base": "2f9e2:Skyrim.esm"
        },
        "4": {
          "word": "a master vampire",
          "base": "2f9e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Nightcaller Temple",
      "hold": "the Pale",
      "design": "The designer's hold list, #9584",
      "location": "192b9:Skyrim.esm",
      "tiers": [
        2,
        3,
        4,
        5
      ],
      "cells": [
        "9aa4a:Skyrim.esm"
      ],
      "waysIn": {
        "17081:Skyrim.esm": {
          "room": "9aa4a:Skyrim.esm",
          "pos": [
            4701.27685546875,
            -157.0880126953125,
            -649.0882568359375
          ],
          "rot": [
            0.0,
            0.0,
            -0.785398006439209
          ]
        }
      },
      "copies": {
        "3": {
          "first": "3bc000",
          "cells": {
            "9aa4a:Skyrim.esm": "3bc000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "3c0000",
          "cells": {
            "9aa4a:Skyrim.esm": "3c0000:Thornswood-Content.esp"
          }
        },
        "5": {
          "first": "3c4000",
          "cells": {
            "9aa4a:Skyrim.esm": "3c4000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "2": [
          "vaermina"
        ],
        "3": [
          "vaermina"
        ],
        "4": [
          "vaermina"
        ],
        "5": [
          "orc",
          "vaermina",
          "bandit"
        ]
      },
      "bosses": {
        "2": {
          "word": "a priest of Vaermina",
          "base": "ThornswoodVaerminaPriest"
        },
        "3": {
          "word": "a priest of Vaermina",
          "base": "ThornswoodVaerminaPriest"
        },
        "4": {
          "word": "a priest of Vaermina",
          "base": "ThornswoodVaerminaPriest"
        }
      }
    },
    {
      "name": "Volkihar Ruins",
      "hold": "Haafingar",
      "location": "285a:Dawnguard.esm",
      "tiers": [
        5
      ],
      "cells": [
        "285a:Dawnguard.esm"
      ],
      "factions": [
        "Volkihar Clan",
        "Dawnguard"
      ],
      "copies": {},
      "joins": {
        "5": [
          "skeleton",
          "vampire"
        ]
      }
    },
    {
      "name": "Dustman's Cairn",
      "hold": "Whiterun",
      "location": "19173:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        5
      ],
      "design": "The designer's hold list, #9582",
      "cells": [
        "1528c:Skyrim.esm",
        "2a03a:Skyrim.esm"
      ],
      "waysIn": {
        "f5b80:Skyrim.esm": {
          "room": "1528c:Skyrim.esm",
          "pos": [
            320.0,
            -2816.0,
            127.35501098632812
          ],
          "rot": [
            0.0,
            0.0,
            0.0
          ]
        }
      },
      "copies": {
        "2": {
          "first": "258000",
          "cells": {
            "1528c:Skyrim.esm": "258000:Thornswood-Content.esp",
            "2a03a:Skyrim.esm": "258001:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "25c000",
          "cells": {
            "1528c:Skyrim.esm": "25c000:Thornswood-Content.esp",
            "2a03a:Skyrim.esm": "25c001:Thornswood-Content.esp"
          }
        },
        "5": {
          "first": "328000",
          "cells": {
            "1528c:Skyrim.esm": "328000:Thornswood-Content.esp",
            "2a03a:Skyrim.esm": "328001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever",
          "skeleton"
        ],
        "2": [
          "draugr",
          "skeleton"
        ],
        "3": [
          "draugr",
          "spider"
        ],
        "5": [
          "draugr",
          "silverhand"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        }
      },
      "factions": [
        "Companions",
        "Silver Hand"
      ]
    },
    {
      "name": "Morvunskar",
      "hold": "Eastmarch",
      "location": "1927d:Skyrim.esm",
      "tiers": [
        5
      ],
      "cells": [
        "15239:Skyrim.esm"
      ],
      "copies": {},
      "joins": {
        "5": [
          "warlock"
        ]
      }
    },
    {
      "name": "Hob's Fall Cave",
      "hold": "Winterhold",
      "design": "The designer's hold list, #9584",
      "location": "19198:Skyrim.esm",
      "tiers": [
        2,
        3,
        5
      ],
      "cells": [
        "1525f:Skyrim.esm"
      ],
      "waysIn": {
        "15e09:Skyrim.esm": {
          "room": "1525f:Skyrim.esm",
          "pos": [
            2481.666259765625,
            899.5316772460938,
            7646.185546875
          ],
          "rot": [
            0.0,
            -0.0,
            -1.4207881689071655
          ]
        }
      },
      "copies": {
        "3": {
          "first": "3c8000",
          "cells": {
            "1525f:Skyrim.esm": "3c8000:Thornswood-Content.esp"
          }
        },
        "5": {
          "first": "3cc000",
          "cells": {
            "1525f:Skyrim.esm": "3cc000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "2": [
          "skeleton",
          "icewraith"
        ],
        "3": [
          "skeleton",
          "icewraith",
          "warlock"
        ],
        "5": [
          "warlock",
          "skeleton"
        ]
      },
      "bosses": {
        "2": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        },
        "3": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        }
      }
    },
    {
      "name": "Korvanjund",
      "hold": "the Pale",
      "design": "The designer's hold list, #9584",
      "location": "19261:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4,
        5
      ],
      "cells": [
        "152a1:Skyrim.esm",
        "2954c:Skyrim.esm",
        "2954d:Skyrim.esm"
      ],
      "waysIn": {
        "15d85:Skyrim.esm": {
          "room": "152a1:Skyrim.esm",
          "pos": [
            -255.9997100830078,
            -5952.0,
            608.0
          ],
          "rot": [
            0.0,
            0.0,
            0.0
          ]
        }
      },
      "copies": {
        "2": {
          "first": "380000",
          "cells": {
            "152a1:Skyrim.esm": "380000:Thornswood-Content.esp",
            "2954c:Skyrim.esm": "380001:Thornswood-Content.esp",
            "2954d:Skyrim.esm": "380002:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "384000",
          "cells": {
            "152a1:Skyrim.esm": "384000:Thornswood-Content.esp",
            "2954c:Skyrim.esm": "384001:Thornswood-Content.esp",
            "2954d:Skyrim.esm": "384002:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "388000",
          "cells": {
            "152a1:Skyrim.esm": "388000:Thornswood-Content.esp",
            "2954c:Skyrim.esm": "388001:Thornswood-Content.esp",
            "2954d:Skyrim.esm": "388002:Thornswood-Content.esp"
          }
        },
        "5": {
          "first": "38c000",
          "cells": {
            "152a1:Skyrim.esm": "38c000:Thornswood-Content.esp",
            "2954c:Skyrim.esm": "38c001:Thornswood-Content.esp",
            "2954d:Skyrim.esm": "38c002:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton",
          "skeever"
        ],
        "2": [
          "skeleton",
          "skeever",
          "draugr"
        ],
        "3": [
          "skeleton",
          "draugr"
        ],
        "4": [
          "stormcloak"
        ],
        "5": [
          "draugr"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "4": {
          "word": "a Stormcloak commander",
          "base": "ThornswoodStormcloakCommander"
        }
      }
    },
    {
      "name": "Graywinter Watch",
      "hold": "Whiterun",
      "location": "1918b:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "design": "The designer's hold list, #9582",
      "cells": [
        "1526c:Skyrim.esm"
      ],
      "waysIn": {
        "15def:Skyrim.esm": {
          "room": "1526c:Skyrim.esm",
          "pos": [
            937.3067626953125,
            623.6875610351562,
            284.19384765625
          ],
          "rot": [
            0.0,
            -0.0,
            -3.141592502593994
          ]
        }
      },
      "copies": {
        "2": {
          "first": "238000",
          "cells": {
            "1526c:Skyrim.esm": "238000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "23c000",
          "cells": {
            "1526c:Skyrim.esm": "23c000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "troll"
        ],
        "2": [
          "troll"
        ],
        "3": [
          "troll"
        ]
      }
    },
    {
      "name": "Redoran's Retreat",
      "hold": "Whiterun",
      "quiet": true,
      "location": "19295:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "design": "The designer's hold list, #9582",
      "cells": [
        "15224:Skyrim.esm"
      ],
      "waysIn": {
        "15e79:Skyrim.esm": {
          "room": "15224:Skyrim.esm",
          "pos": [
            341.23797607421875,
            269.4744873046875,
            77.92081451416016
          ],
          "rot": [
            0.0,
            -0.0,
            -1.570796012878418
          ]
        }
      },
      "copies": {
        "2": {
          "first": "240000",
          "cells": {
            "15224:Skyrim.esm": "240000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "244000",
          "cells": {
            "15224:Skyrim.esm": "244000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "248000",
          "cells": {
            "15224:Skyrim.esm": "248000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "bandit"
        ],
        "2": [
          "bandit"
        ],
        "3": [
          "bandit"
        ],
        "4": [
          "bandit"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        },
        "3": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        },
        "4": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Broken Fang Cave",
      "hold": "Whiterun",
      "solo": [3],
      "location": "1914d:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "design": "The designer's hold list, #9582",
      "cells": [
        "152b1:Skyrim.esm"
      ],
      "waysIn": {
        "15d6d:Skyrim.esm": {
          "room": "152b1:Skyrim.esm",
          "pos": [
            298.3975524902344,
            -683.6236572265625,
            164.55787658691406
          ],
          "rot": [
            0.0,
            -0.0,
            5.960465188081798e-08
          ]
        }
      },
      "copies": {
        "2": {
          "first": "24c000",
          "cells": {
            "152b1:Skyrim.esm": "24c000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "250000",
          "cells": {
            "152b1:Skyrim.esm": "250000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "254000",
          "cells": {
            "152b1:Skyrim.esm": "254000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "skeleton",
          "warlock"
        ],
        "3": [
          "skeleton",
          "warlock"
        ],
        "4": [
          "skeleton",
          "warlock"
        ]
      },
      "bosses": {
        "2": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        },
        "3": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        },
        "4": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        }
      }
    },
    {
      "name": "Brittleshin Pass",
      "hold": "Whiterun",
      "solo": [3],
      "location": "19197:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "design": "The designer's hold list, #9582",
      "cells": [
        "81dec:Skyrim.esm"
      ],
      "waysIn": {
        "821c0:Skyrim.esm": {
          "room": "81dec:Skyrim.esm",
          "pos": [
            -12787.8857421875,
            2324.967529296875,
            -708.7001953125
          ],
          "rot": [
            0.0,
            -0.0,
            0.5123966336250305
          ]
        },
        "8220f:Skyrim.esm": {
          "room": "81dec:Skyrim.esm",
          "pos": [
            -6660.0283203125,
            8321.11328125,
            844.7116088867188
          ],
          "rot": [
            0.0,
            -0.0,
            -2.254197120666504
          ]
        }
      },
      "copies": {
        "2": {
          "first": "260000",
          "cells": {
            "81dec:Skyrim.esm": "260000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "264000",
          "cells": {
            "81dec:Skyrim.esm": "264000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "skeleton",
          "draugr",
          "ghost"
        ],
        "3": [
          "vampire",
          "warlock",
          "draugr",
          "skeleton",
          "ghost"
        ]
      },
      "bosses": {
        "2": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        },
        "3": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        }
      }
    },
    {
      "name": "Cold Rock Pass",
      "hold": "Whiterun",
      "location": "bc0a3:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "design": "The designer's hold list, #9582",
      "cells": [
        "54d0e:Skyrim.esm"
      ],
      "waysIn": {
        "54d1e:Skyrim.esm": {
          "room": "54d0e:Skyrim.esm",
          "pos": [
            1570.4403076171875,
            1626.4410400390625,
            7042.7060546875
          ],
          "rot": [
            0.0,
            -0.0,
            -0.1492197960615158
          ]
        },
        "54d5d:Skyrim.esm": {
          "room": "54d0e:Skyrim.esm",
          "pos": [
            3038.28857421875,
            6255.40966796875,
            6718.451171875
          ],
          "rot": [
            0.0,
            -0.0,
            -1.2584044933319092
          ]
        }
      },
      "copies": {
        "2": {
          "first": "268000",
          "cells": {
            "54d0e:Skyrim.esm": "268000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "26c000",
          "cells": {
            "54d0e:Skyrim.esm": "26c000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "270000",
          "cells": {
            "54d0e:Skyrim.esm": "270000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "wolf"
        ],
        "2": [
          "wolf",
          "bear"
        ],
        "3": [
          "wolf",
          "bear",
          "sabrecat"
        ],
        "4": [
          "wolf",
          "bear",
          "sabrecat"
        ]
      }
    },
    {
      "name": "Movarth's Lair",
      "hold": "Hjaalmarch",
      "quiet": true,
      "location": "1bdfc:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "design": "The designer's hold list, #9583",
      "cells": [
        "1526f:Skyrim.esm"
      ],
      "waysIn": {
        "15de9:Skyrim.esm": {
          "room": "1526f:Skyrim.esm",
          "pos": [
            -1247.685546875,
            71.38267517089844,
            6723.83984375
          ],
          "rot": [
            0.0,
            -0.0,
            1.5623962879180908
          ]
        }
      },
      "copies": {
        "2": {
          "first": "274000",
          "cells": {
            "1526f:Skyrim.esm": "274000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "278000",
          "cells": {
            "1526f:Skyrim.esm": "278000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "27c000",
          "cells": {
            "1526f:Skyrim.esm": "27c000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "draugr",
          "skeleton"
        ],
        "2": [
          "draugr",
          "skeleton",
          "warlock"
        ],
        "3": [
          "vampire"
        ],
        "4": [
          "draugr",
          "skeleton",
          "vampire",
          "warlock"
        ]
      },
      "bossRef": "d3beb:Skyrim.esm",
      "bosses": {
        "2": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        },
        "3": {
          "word": "a master vampire",
          "base": "2f9e2:Skyrim.esm"
        },
        "4": {
          "word": "a master vampire",
          "base": "2f9e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Brood Cavern",
      "hold": "Hjaalmarch",
      "location": "19150:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "design": "The designer's hold list, #9583",
      "cells": [
        "152ae:Skyrim.esm"
      ],
      "waysIn": {
        "15d73:Skyrim.esm": {
          "room": "152ae:Skyrim.esm",
          "pos": [
            986.9076538085938,
            -539.1162719726562,
            -15.035515785217285
          ],
          "rot": [
            0.0,
            -0.0,
            5.960465188081798e-08
          ]
        }
      },
      "copies": {
        "2": {
          "first": "28c000",
          "cells": {
            "152ae:Skyrim.esm": "28c000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "290000",
          "cells": {
            "152ae:Skyrim.esm": "290000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "294000",
          "cells": {
            "152ae:Skyrim.esm": "294000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "bandit"
        ],
        "2": [
          "bandit"
        ],
        "3": [
          "bandit",
          "thalmor-agent"
        ],
        "4": [
          "bandit",
          "thalmor-agent"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        },
        "3": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        },
        "4": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Orotheim",
      "hold": "Hjaalmarch",
      "location": "19286:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "design": "The designer's hold list, #9583",
      "cells": [
        "15233:Skyrim.esm"
      ],
      "waysIn": {
        "4ba93:Skyrim.esm": {
          "room": "15233:Skyrim.esm",
          "pos": [
            -3688.80517578125,
            779.3831176757812,
            -61.688865661621094
          ],
          "rot": [
            0.0,
            -0.0,
            3.038200616836548
          ]
        }
      },
      "copies": {
        "2": {
          "first": "298000",
          "cells": {
            "15233:Skyrim.esm": "298000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "29c000",
          "cells": {
            "15233:Skyrim.esm": "29c000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "2a0000",
          "cells": {
            "15233:Skyrim.esm": "2a0000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "bandit"
        ],
        "2": [
          "bandit"
        ],
        "3": [
          "bandit",
          "deserter-studded"
        ],
        "4": [
          "bandit",
          "deserter-scaled",
          "wolf"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        },
        "3": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        },
        "4": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Bronze Water Cave",
      "hold": "the Pale",
      "location": "46bac:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "design": "The designer's hold list, #9584",
      "cells": [
        "54226:Skyrim.esm",
        "466cb:Skyrim.esm"
      ],
      "waysIn": {
        "54610:Skyrim.esm": {
          "room": "54226:Skyrim.esm",
          "pos": [
            3569.139404296875,
            1582.1671142578125,
            -5915.72998046875
          ],
          "rot": [
            0.0,
            -0.0,
            -1.6999952793121338
          ]
        }
      },
      "copies": {
        "2": {
          "first": "2a4000",
          "cells": {
            "54226:Skyrim.esm": "2a4000:Thornswood-Content.esp",
            "466cb:Skyrim.esm": "2a4001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "troll"
        ]
      },
      "bosses": {
        "2": {
          "word": "a frost troll",
          "base": "23abb:Skyrim.esm",
          "ambush": "f4c90:Skyrim.esm"
        }
      }
    },
    {
      "name": "Silverdrift Lair",
      "hold": "the Pale",
      "location": "192aa:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "design": "The designer's hold list, #9584",
      "cells": [
        "15210:Skyrim.esm"
      ],
      "waysIn": {
        "15ea2:Skyrim.esm": {
          "room": "15210:Skyrim.esm",
          "pos": [
            -5568.0,
            4352.0,
            -320.0
          ],
          "rot": [
            0.0,
            -0.0,
            1.5707963705062866
          ]
        }
      },
      "copies": {
        "2": {
          "first": "2a8000",
          "cells": {
            "15210:Skyrim.esm": "2a8000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "2ac000",
          "cells": {
            "15210:Skyrim.esm": "2ac000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "2b0000",
          "cells": {
            "15210:Skyrim.esm": "2b0000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "draugr",
          "skeleton"
        ],
        "3": [
          "draugr",
          "skeleton",
          "ghost"
        ],
        "4": [
          "draugr",
          "skeleton",
          "ghost",
          "warlock"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "4": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        }
      }
    },
    {
      "name": "Frostmere Crypt",
      "hold": "the Pale",
      "location": "192b8:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "design": "The designer's hold list, #9584",
      "cells": [
        "abd31:Skyrim.esm"
      ],
      "waysIn": {
        "15ebc:Skyrim.esm": {
          "room": "abd31:Skyrim.esm",
          "pos": [
            3414.548828125,
            767.95947265625,
            256.0
          ],
          "rot": [
            0.0,
            -0.0,
            -1.5499985218048096
          ]
        },
        "d0e4b:Skyrim.esm": {
          "room": "abd31:Skyrim.esm",
          "pos": [
            1281.464599609375,
            3808.578125,
            -1024.0999755859375
          ],
          "rot": [
            0.0,
            -0.0,
            -3.1387901306152344
          ]
        },
        "e5956:Skyrim.esm": {
          "room": "abd31:Skyrim.esm",
          "pos": [
            -1280.0,
            4688.0,
            -2048.0
          ],
          "rot": [
            0.0,
            -0.0,
            -3.1415927410125732
          ]
        }
      },
      "copies": {
        "2": {
          "first": "2b4000",
          "cells": {
            "abd31:Skyrim.esm": "2b4000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "2b8000",
          "cells": {
            "abd31:Skyrim.esm": "2b8000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "2bc000",
          "cells": {
            "abd31:Skyrim.esm": "2bc000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "wisp"
        ],
        "2": [
          "wisp",
          "ghost"
        ],
        "3": [
          "wisp",
          "ghost"
        ],
        "4": [
          "wisp",
          "ghost"
        ]
      },
      "bossRef": "e594a:Skyrim.esm",
      "bossUp": "Skyrim switches the crypt's last bandit on only for its Pale Lady quest; in a tier with a boss it stands as the wispmother (Patrick's A on q-9587-frostmere-boss, 22 Dec 2026).",
      "bosses": {
        "2": {
          "word": "a wispmother",
          "base": "23abd:Skyrim.esm"
        },
        "3": {
          "word": "a wispmother",
          "base": "23abd:Skyrim.esm"
        },
        "4": {
          "word": "a wispmother",
          "base": "23abd:Skyrim.esm"
        }
      },
      "bossChest": {
        "ref": "e590f:Skyrim.esm",
        "base": "20671:Skyrim.esm",
        "why": "The crypt's only chest below the bandits' hall, on the way down to the wispmother, takes TreasDraugrChestBoss as its end chest in a tier with a boss (Patrick's A on q-9587-frostmere-boss, 22 Dec 2026)."
      }
    },
    {
      "name": "Ironbind Barrow",
      "hold": "the Pale",
      "location": "350bc:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "design": "The designer's hold list, #9584",
      "cells": [
        "35604:Skyrim.esm"
      ],
      "waysIn": {
        "3ed72:Skyrim.esm": {
          "room": "35604:Skyrim.esm",
          "pos": [
            -2345.94580078125,
            -7892.19091796875,
            238.77407836914062
          ],
          "rot": [
            0.0,
            -0.0,
            -0.15999895334243774
          ]
        },
        "643e6:Skyrim.esm": {
          "room": "35604:Skyrim.esm",
          "pos": [
            4972.38330078125,
            5439.041015625,
            707.7540283203125
          ],
          "rot": [
            0.0,
            0.0,
            1.5707964897155762
          ]
        }
      },
      "copies": {
        "2": {
          "first": "2c0000",
          "cells": {
            "35604:Skyrim.esm": "2c0000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "2c4000",
          "cells": {
            "35604:Skyrim.esm": "2c4000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton",
          "skeever"
        ],
        "2": [
          "draugr",
          "skeleton",
          "skeever",
          "spider"
        ],
        "3": [
          "draugr",
          "skeleton",
          "ghost",
          "warlock",
          "icewraith",
          "spider",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        }
      }
    },
    {
      "name": "Embershard Mine",
      "hold": "Falkreath",
      "location": "b712c:Skyrim.esm",
      "tiers": [
        2
      ],
      "design": "The designer's hold list, #9585",
      "cells": [
        "b6be6:Skyrim.esm"
      ],
      "copies": {},
      "enemies": {
        "2": [
          "bandit"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Cracked Tusk Keep",
      "hold": "Falkreath",
      "location": "1918d:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "design": "The designer's hold list, #9585",
      "cells": [
        "1526a:Skyrim.esm",
        "65ab6:Skyrim.esm"
      ],
      "waysIn": {
        "59b94:Skyrim.esm": {
          "room": "1526a:Skyrim.esm",
          "pos": [
            -513.1131591796875,
            -285.91552734375,
            8.0
          ],
          "rot": [
            0.0,
            -0.0,
            0.05000000074505806
          ]
        },
        "59bc1:Skyrim.esm": {
          "room": "1526a:Skyrim.esm",
          "pos": [
            1120.0,
            1088.0,
            -256.0
          ],
          "rot": [
            0.0,
            -0.0,
            -1.5707963705062866
          ]
        },
        "6b227:Skyrim.esm": {
          "room": "1526a:Skyrim.esm",
          "pos": [
            -2096.0,
            735.9999389648438,
            208.0
          ],
          "rot": [
            -5.662442390530487e-07,
            0.0,
            2.356194496154785
          ]
        }
      },
      "copies": {
        "2": {
          "first": "2c8000",
          "cells": {
            "1526a:Skyrim.esm": "2c8000:Thornswood-Content.esp",
            "65ab6:Skyrim.esm": "2c8001:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "2cc000",
          "cells": {
            "1526a:Skyrim.esm": "2cc000:Thornswood-Content.esp",
            "65ab6:Skyrim.esm": "2cc001:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "2d0000",
          "cells": {
            "1526a:Skyrim.esm": "2d0000:Thornswood-Content.esp",
            "65ab6:Skyrim.esm": "2d0001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "orc",
          "bandit"
        ],
        "2": [
          "orc",
          "bandit"
        ],
        "3": [
          "orc",
          "bandit"
        ],
        "4": [
          "orc",
          "bandit"
        ]
      },
      "bosses": {
        "2": {
          "word": "an orc chief",
          "base": "e8b1f:Skyrim.esm"
        },
        "3": {
          "word": "an orc chief",
          "base": "e8b1f:Skyrim.esm"
        },
        "4": {
          "word": "an orc chief",
          "base": "e8b1f:Skyrim.esm"
        }
      }
    },
    {
      "name": "Shriekwind Bastion",
      "hold": "Falkreath",
      "location": "a0e30:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "design": "The designer's hold list, #9585",
      "cells": [
        "a1a61:Skyrim.esm"
      ],
      "waysIn": {
        "a8123:Skyrim.esm": {
          "room": "a1a61:Skyrim.esm",
          "pos": [
            4607.193359375,
            -3447.92138671875,
            4690.0927734375
          ],
          "rot": [
            0.0,
            0.0,
            1.983189344406128
          ]
        },
        "a8128:Skyrim.esm": {
          "room": "a1a61:Skyrim.esm",
          "pos": [
            385.88916015625,
            2761.987548828125,
            -986.83544921875
          ],
          "rot": [
            0.0,
            -0.0,
            3.1260087490081787
          ]
        },
        "c5f3e:Skyrim.esm": {
          "room": "a1a61:Skyrim.esm",
          "pos": [
            -4319.9140625,
            6375.712890625,
            2495.545654296875
          ],
          "rot": [
            0.0,
            0.0,
            2.6939537525177
          ]
        }
      },
      "copies": {
        "2": {
          "first": "2d4000",
          "cells": {
            "a1a61:Skyrim.esm": "2d4000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "2d8000",
          "cells": {
            "a1a61:Skyrim.esm": "2d8000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "2dc000",
          "cells": {
            "a1a61:Skyrim.esm": "2dc000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton",
          "skeever"
        ],
        "2": [
          "skeleton",
          "skeever",
          "draugr",
          "ghost"
        ],
        "3": [
          "vampire"
        ],
        "4": [
          "skeleton",
          "draugr",
          "ghost",
          "vampire",
          "warlock"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a master vampire",
          "base": "2f9e2:Skyrim.esm"
        },
        "4": {
          "word": "a master vampire",
          "base": "2f9e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Ilinalta's Deep",
      "hold": "Falkreath",
      "location": "1919c:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "design": "The designer's hold list, #9585",
      "cells": [
        "15258:Skyrim.esm",
        "3fc8f:Skyrim.esm"
      ],
      "waysIn": {
        "15e11:Skyrim.esm": {
          "room": "15258:Skyrim.esm",
          "pos": [
            279.5765380859375,
            -657.640625,
            187.0376739501953
          ],
          "rot": [
            0.0,
            0.0,
            0.0
          ]
        },
        "4fe71:Skyrim.esm": {
          "room": "3fc8f:Skyrim.esm",
          "pos": [
            989.009521484375,
            4132.31201171875,
            575.3685913085938
          ],
          "rot": [
            0.0,
            -0.0,
            3.8331875801086426
          ]
        }
      },
      "copies": {
        "2": {
          "first": "2e0000",
          "cells": {
            "15258:Skyrim.esm": "2e0000:Thornswood-Content.esp",
            "3fc8f:Skyrim.esm": "2e0001:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "2e4000",
          "cells": {
            "15258:Skyrim.esm": "2e4000:Thornswood-Content.esp",
            "3fc8f:Skyrim.esm": "2e4001:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "2e8000",
          "cells": {
            "15258:Skyrim.esm": "2e8000:Thornswood-Content.esp",
            "3fc8f:Skyrim.esm": "2e8001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "skeleton",
          "ghost"
        ],
        "3": [
          "skeleton",
          "ghost",
          "warlock"
        ],
        "4": [
          "skeleton",
          "ghost",
          "warlock",
          "vampire"
        ]
      },
      "bosses": {
        "2": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        },
        "3": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        },
        "4": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        }
      }
    },
    {
      "name": "Fort Dunstad",
      "hold": "the Pale",
      "location": "1917e:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "design": "The designer's hold list, #9584",
      "cells": [
        "15282:Skyrim.esm",
        "52390:Skyrim.esm",
        "5258c:Skyrim.esm",
        "7144c:Skyrim.esm"
      ],
      "waysIn": {
        "15dd3:Skyrim.esm": {
          "room": "15282:Skyrim.esm",
          "pos": [
            256.0,
            -640.0,
            4.396945953369141
          ],
          "rot": [
            0.0,
            -0.0,
            4.4703489265884855e-07
          ]
        },
        "52479:Skyrim.esm": {
          "room": "52390:Skyrim.esm",
          "pos": [
            -1403.061767578125,
            -644.8279418945312,
            2624.0
          ],
          "rot": [
            0.0,
            -0.0,
            -3.097782850265503
          ]
        },
        "525e5:Skyrim.esm": {
          "room": "52390:Skyrim.esm",
          "pos": [
            129.3502960205078,
            398.0860900878906,
            1844.07421875
          ],
          "rot": [
            0.0,
            0.0,
            -3.1415927410125732
          ]
        },
        "525e9:Skyrim.esm": {
          "room": "52390:Skyrim.esm",
          "pos": [
            -731.2664794921875,
            -337.1507568359375,
            2112.0
          ],
          "rot": [
            0.0,
            0.0,
            -2.356194496154785
          ]
        },
        "525f7:Skyrim.esm": {
          "room": "5258c:Skyrim.esm",
          "pos": [
            256.0,
            320.0,
            768.0
          ],
          "rot": [
            0.0,
            0.0,
            0.0
          ]
        },
        "52625:Skyrim.esm": {
          "room": "15282:Skyrim.esm",
          "pos": [
            -1941.705078125,
            -96.70623779296875,
            512.0888061523438
          ],
          "rot": [
            0.0,
            0.0,
            1.5707963705062866
          ]
        },
        "715a9:Skyrim.esm": {
          "room": "7144c:Skyrim.esm",
          "pos": [
            148.66265869140625,
            224.0297088623047,
            913.6715698242188
          ],
          "rot": [
            0.0,
            0.0,
            0.0
          ]
        }
      },
      "copies": {
        "2": {
          "first": "2fc000",
          "cells": {
            "15282:Skyrim.esm": "2fc000:Thornswood-Content.esp",
            "52390:Skyrim.esm": "2fc001:Thornswood-Content.esp",
            "5258c:Skyrim.esm": "2fc002:Thornswood-Content.esp",
            "7144c:Skyrim.esm": "2fc003:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "300000",
          "cells": {
            "15282:Skyrim.esm": "300000:Thornswood-Content.esp",
            "52390:Skyrim.esm": "300001:Thornswood-Content.esp",
            "5258c:Skyrim.esm": "300002:Thornswood-Content.esp",
            "7144c:Skyrim.esm": "300003:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "304000",
          "cells": {
            "15282:Skyrim.esm": "304000:Thornswood-Content.esp",
            "52390:Skyrim.esm": "304001:Thornswood-Content.esp",
            "5258c:Skyrim.esm": "304002:Thornswood-Content.esp",
            "7144c:Skyrim.esm": "304003:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "bandit"
        ],
        "2": [
          "bandit"
        ],
        "3": [
          "bandit"
        ],
        "4": [
          "bandit"
        ]
      }
    },
    {
      "name": "Fort Fellhammer",
      "hold": "the Pale",
      "location": "1917f:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "design": "The designer's hold list, #9584",
      "cells": [
        "15284:Skyrim.esm",
        "446bf:Skyrim.esm"
      ],
      "waysIn": {
        "15dd5:Skyrim.esm": {
          "room": "15284:Skyrim.esm",
          "pos": [
            36.45704650878906,
            39.850547790527344,
            11.088088989257812
          ],
          "rot": [
            0.0,
            -0.0,
            0.4854058623313904
          ]
        },
        "44740:Skyrim.esm": {
          "room": "446bf:Skyrim.esm",
          "pos": [
            -765.8677978515625,
            -564.6888427734375,
            -50.28111267089844
          ],
          "rot": [
            0.0,
            -0.0,
            0.7853981852531433
          ]
        }
      },
      "copies": {
        "2": {
          "first": "308000",
          "cells": {
            "15284:Skyrim.esm": "308000:Thornswood-Content.esp",
            "446bf:Skyrim.esm": "308001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "deserter-studded"
        ],
        "2": [
          "deserter-scaled",
          "stormcloak"
        ]
      },
      "bosses": {
        "2": {
          "word": "a deserter leader",
          "base": "ThornswoodDeserterLeader"
        }
      }
    },
    {
      "name": "Kolbjorn Barrow",
      "hold": "Solstheim",
      "location": "142bb:Dragonborn.esm",
      "tiers": [
        4
      ],
      "cells": [
        "142ee:Dragonborn.esm"
      ],
      "copies": {},
      "bosses": {
        "4": {
          "word": "a dragon priest",
          "base": "2025c:Skyrim.esm"
        }
      }
    },
    {
      "name": "White River Watch",
      "hold": "Whiterun",
      "design": "The designer's hold list, #9582",
      "location": "192c5:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "151f9:Skyrim.esm"
      ],
      "holds": {
        "1": [
          5,
          7
        ],
        "2": [
          8,
          12
        ],
        "3": [
          10,
          14
        ]
      },
      "waysIn": {
        "15ed2:Skyrim.esm": {
          "room": "151f9:Skyrim.esm",
          "pos": [
            2700.36328125,
            -1967.7919921875,
            -225.94552612304688
          ],
          "rot": [
            0.0,
            -0.0,
            -0.10000002384185791
          ]
        }
      },
      "waysOut": {
        "1c3df:Skyrim.esm": {
          "room": "151f9:Skyrim.esm",
          "why": "the door on the overlook opens beside the upper chamber, where the leaders and the end chest are; inside, it leads out to the overlook"
        }
      },
      "copies": {
        "2": {
          "first": "32c000",
          "cells": {
            "151f9:Skyrim.esm": "32c000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "330000",
          "cells": {
            "151f9:Skyrim.esm": "330000:Thornswood-Content.esp"
          }
        }
      },
      "stays": {
        "86a88:Skyrim.esm": "the bandits' caged wolf, no deserter",
        "1c401:Skyrim.esm": "Ulfr the Blind, one of Skyrim's named people, whom the NPC catalogue takes out of every tier by his name",
        "e166a:Skyrim.esm": "a bandit who lies dead in the watch"
      },
      "enemies": {
        "1": [
          "deserter-studded"
        ],
        "2": [
          "deserter-scaled"
        ],
        "3": [
          "deserter-scaled",
          "deserter-carved",
          "deserter-leather",
          "deserter-steel",
          "deserter-studded"
        ]
      },
      "bosses": {
        "2": {
          "word": "a pair of deserter leaders",
          "base": "ThornswoodDeserterLeader",
          "with": [
            {
              "base": "ThornswoodDeserterLeader"
            }
          ]
        },
        "3": {
          "word": "a deserter lieutenant and a sergeant",
          "base": "ThornswoodDeserterLieutenant",
          "with": [
            {
              "base": "ThornswoodDeserterSergeant"
            }
          ]
        }
      },
      "loot": {
        "1": {
          "urn": [
            1,
            3
          ],
          "chest": [
            3,
            7
          ],
          "end": [
            6,
            10
          ],
          "gear": [
            [
              "iron sword",
              "iron war axe",
              "iron dagger",
              "iron greatsword",
              "iron mace"
            ],
            [
              "studded armor"
            ]
          ],
          "body": {
            "things": 2,
            "gold": [
              1,
              5
            ],
            "of": [
              "skull",
              "iron dagger",
              "studded armor",
              "lockpick"
            ]
          }
        },
        "2": {
          "urn": [
            3,
            6
          ],
          "chest": [
            6,
            10
          ],
          "end": [
            11,
            20
          ],
          "gear": [
            [
              "iron sword",
              "iron war axe",
              "iron dagger",
              "iron greatsword",
              "iron mace",
              "steel sword",
              "steel war axe",
              "steel dagger"
            ],
            [
              "scaled armor",
              "scaled boots",
              "scaled bracers",
              "scaled helmet"
            ]
          ],
          "body": {
            "things": 4,
            "gold": [
              4,
              9
            ],
            "of": [
              "skull",
              "iron dagger",
              "lockpick",
              "scaled armor",
              "scaled boots",
              "scaled bracers",
              "scaled helmet"
            ]
          }
        },
        "3": {
          "urn": [
            5,
            9
          ],
          "chest": [
            6,
            12
          ],
          "end": [
            15,
            35
          ],
          "gear": [
            [
              "iron sword",
              "iron war axe",
              "iron dagger",
              "iron greatsword",
              "iron mace",
              "steel sword",
              "steel war axe",
              "steel dagger"
            ],
            [
              "studded armor",
              "scaled armor",
              "scaled boots",
              "scaled bracers",
              "scaled helmet",
              "nordic carved armor",
              "nordic carved boots",
              "nordic carved gauntlets",
              "leather armor",
              "leather helmet",
              "steel armor",
              "steel helmet"
            ]
          ],
          "body": {
            "things": 5,
            "gold": [
              6,
              10
            ],
            "of": [
              "skull",
              "iron dagger",
              "lockpick",
              "Ancient Nord Sword",
              "Ancient Nord Arrow",
              "studded armor",
              "scaled armor",
              "scaled boots",
              "scaled bracers",
              "scaled helmet",
              "nordic carved armor",
              "nordic carved boots",
              "nordic carved gauntlets",
              "leather armor",
              "leather helmet",
              "steel armor",
              "steel helmet"
            ]
          }
        }
      },
      "endChestLock": {
        "1": 1
      }
    },
    {
      "name": "Bloated Man's Grotto",
      "hold": "Falkreath",
      "design": "The designer's hold list, #9585",
      "location": "18eef:Skyrim.esm",
      "tiers": [
        2,
        3,
        4
      ],
      "cells": [
        "1fae2:Skyrim.esm"
      ],
      "holds": {
        "2": [
          6,
          6
        ],
        "3": [
          6,
          6
        ],
        "4": [
          3,
          5
        ]
      },
      "waysIn": {
        "1bb3a:Skyrim.esm": {
          "room": "1fae2:Skyrim.esm",
          "pos": [
            1912.2391357421875,
            -2625.857666015625,
            1774.46044921875
          ],
          "rot": [
            0.0,
            -0.0,
            -0.7999942302703857
          ]
        }
      },
      "copies": {
        "3": {
          "first": "334000",
          "cells": {
            "1fae2:Skyrim.esm": "334000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "338000",
          "cells": {
            "1fae2:Skyrim.esm": "338000:Thornswood-Content.esp"
          }
        }
      },
      "stays": {
        "85535:Skyrim.esm": "switched on only by Skyrim's own quest of the hunt, which nobody here is on",
        "85536:Skyrim.esm": "switched on only by Skyrim's own quest of the hunt, which nobody here is on",
        "85538:Skyrim.esm": "switched on only by Skyrim's own quest of the hunt, which nobody here is on",
        "85539:Skyrim.esm": "switched on only by Skyrim's own quest of the hunt, which nobody here is on",
        "8552d:Skyrim.esm": "switched on only by Skyrim's own quest of the hunt, which nobody here is on",
        "8552e:Skyrim.esm": "switched on only by Skyrim's own quest of the hunt, which nobody here is on",
        "8552f:Skyrim.esm": "switched on only by Skyrim's own quest of the hunt, which nobody here is on",
        "85529:Skyrim.esm": "switched on only by Skyrim's own quest of the hunt, which nobody here is on",
        "f9a4e:Skyrim.esm": "switched on only by Skyrim's own quest of the hunt, which nobody here is on",
        "f9a52:Skyrim.esm": "switched on only by Skyrim's own quest of the hunt, which nobody here is on",
        "f9a53:Skyrim.esm": "switched on only by Skyrim's own quest of the hunt, which nobody here is on",
        "f9a55:Skyrim.esm": "switched on only by Skyrim's own quest of the hunt, which nobody here is on"
      },
      "plainChests": {
        "f99cc:Skyrim.esm": {
          "base": "3ac21:Skyrim.esm",
          "why": "a second boss chest of Skyrim's; the designer's list has one final chest, which is 9530b:Skyrim.esm"
        }
      },
      "enemies": {
        "2": [
          "timber-wolf"
        ],
        "3": [
          "timber-wolf",
          "timber-wolf",
          "spriggan",
          "timber-wolf",
          "timber-wolf"
        ],
        "4": [
          "feral-werewolf"
        ]
      },
      "bosses": {
        "2": {
          "word": "an alpha wolf",
          "base": "ThornswoodAlphaWolf"
        },
        "3": {
          "word": "a hunting werewolf",
          "base": "ThornswoodHuntingWerewolf"
        },
        "4": {
          "word": "a feral werewolf and a spriggan",
          "base": "ThornswoodFeralWerewolf",
          "with": [
            {
              "base": "23ab9:Skyrim.esm"
            }
          ]
        }
      },
      "loot": {
        "2": {
          "urn": [
            2,
            4
          ],
          "chest": [
            5,
            10
          ],
          "end": [
            11,
            25
          ],
          "gear": [
            [
              "leather armor",
              "leather helmet",
              "scaled armor",
              "scaled boots",
              "scaled bracers",
              "scaled helmet",
              "steel sword",
              "steel war axe",
              "steel dagger"
            ]
          ],
          "common": [
            "wolf pelt",
            "leather",
            "leather strip",
            "iron arrow",
            "iron ore",
            "iron ingot"
          ],
          "chances": [
            [
              0.05,
              [
                "silver sword",
                "silver greatsword"
              ]
            ]
          ]
        },
        "3": {
          "urn": [
            4,
            6
          ],
          "chest": [
            5,
            10
          ],
          "end": [
            25,
            50
          ],
          "gear": [
            [
              "leather armor",
              "leather helmet",
              "scaled armor",
              "scaled boots",
              "scaled bracers",
              "scaled helmet",
              "silver sword",
              "silver greatsword"
            ]
          ],
          "common": [
            "wolf pelt",
            "werewolf pelt",
            "leather",
            "leather strip",
            "iron arrow",
            "steel arrow",
            "lockpick"
          ],
          "bodies": {
            "beast": [
              "leather",
              "leather strip",
              "iron arrow",
              "hunting bow",
              "iron dagger"
            ],
            "spriggan": [
              "spriggan sap"
            ]
          }
        },
        "4": {
          "urn": [
            10,
            25
          ],
          "chest": [
            30,
            60
          ],
          "end": [
            70,
            150
          ],
          "gear": [
            [
              "leather armor",
              "leather helmet",
              "scaled armor",
              "scaled boots",
              "scaled bracers",
              "scaled helmet",
              "steel armor",
              "steel helmet"
            ],
            [
              "silver sword",
              "silver greatsword"
            ]
          ],
          "common": [
            "silver ingot",
            "wolf pelt",
            "werewolf pelt",
            "leather",
            "leather strip",
            "steel arrow",
            "lockpick"
          ],
          "chances": [
            [
              0.33,
              [
                "spell tome",
                "silver ingot",
                "greater soul gem"
              ]
            ]
          ],
          "bodies": {
            "beast": [
              "leather",
              "leather strip",
              "iron arrow",
              "hunting bow",
              "iron dagger"
            ],
            "spriggan": [
              "spriggan sap"
            ]
          }
        }
      }
    },
    {
      "name": "Halted Stream Camp",
      "hold": "Whiterun",
      "design": "The designer's hold list, #9582",
      "location": "19193:Skyrim.esm",
      "tiers": [
        2
      ],
      "cells": [
        "43fab:Skyrim.esm"
      ],
      "copies": {},
      "enemies": {
        "2": [
          "bandit"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Silent Moons Camp",
      "hold": "Whiterun",
      "design": "The designer's hold list, #9582",
      "location": "192a9:Skyrim.esm",
      "tiers": [
        2,
        3
      ],
      "cells": [
        "15211:Skyrim.esm"
      ],
      "waysIn": {
        "15ea0:Skyrim.esm": {
          "room": "15211:Skyrim.esm",
          "pos": [
            -704.0,
            -160.0,
            479.3550109863281
          ],
          "rot": [
            0.0,
            -0.0,
            1.7484555314695172e-07
          ]
        },
        "53f99:Skyrim.esm": {
          "room": "15211:Skyrim.esm",
          "pos": [
            1386.569580078125,
            -1471.331298828125,
            74.19436645507812
          ],
          "rot": [
            0.0,
            0.0,
            0.0
          ]
        }
      },
      "copies": {
        "3": {
          "first": "33c000",
          "cells": {
            "15211:Skyrim.esm": "33c000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "2": [
          "imperial-renegade"
        ],
        "3": [
          "imperial-renegade",
          "mercenary"
        ]
      },
      "bossChest": {
        "ref": "5403c:Skyrim.esm",
        "base": "2064f:Skyrim.esm",
        "why": "The chest at the end, which Skyrim does not mark as one."
      },
      "bosses": {
        "2": {
          "word": "a renegade captain",
          "base": "ThornswoodRenegadeCaptain"
        },
        "3": {
          "word": "a renegade captain",
          "base": "ThornswoodRenegadeCaptain"
        }
      }
    },
    {
      "name": "Swindler's Den",
      "hold": "Whiterun",
      "design": "The designer's hold list, #9582",
      "location": "18ee2:Skyrim.esm",
      "tiers": [
        2,
        3
      ],
      "cells": [
        "41777:Skyrim.esm"
      ],
      "waysIn": {
        "42477:Skyrim.esm": {
          "room": "41777:Skyrim.esm",
          "pos": [
            1444.3255615234375,
            -1664.4248046875,
            1958.389892578125
          ],
          "rot": [
            0.0,
            -0.0,
            0.0
          ]
        }
      },
      "copies": {
        "3": {
          "first": "340000",
          "cells": {
            "41777:Skyrim.esm": "340000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "2": [
          "imperial-deserter"
        ],
        "3": [
          "imperial-deserter",
          "imperial-defector"
        ]
      },
      "bossRef": "42469:Skyrim.esm",
      "bosses": {
        "2": {
          "word": "a deserter captain",
          "base": "ThornswoodImperialDeserterCaptain"
        },
        "3": {
          "word": "a deserter captain",
          "base": "ThornswoodImperialDeserterCaptain"
        }
      }
    },
    {
      "name": "Rannveig's Fast",
      "hold": "Whiterun",
      "design": "The designer's hold list, #9582",
      "location": "19290:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "cells": [
        "15229:Skyrim.esm"
      ],
      "waysIn": {
        "15e71:Skyrim.esm": {
          "room": "15229:Skyrim.esm",
          "pos": [
            -1984.4560546875,
            1600.232421875,
            64.0
          ],
          "rot": [
            0.0,
            -0.0,
            1.7484555314695172e-07
          ]
        }
      },
      "waysOut": {
        "104191:Skyrim.esm": {
          "room": "15229:Skyrim.esm",
          "why": "the back door from the lowest hall, beside the warlock; inside, it leads out to the hillside"
        }
      },
      "copies": {
        "2": {
          "first": "344000",
          "cells": {
            "15229:Skyrim.esm": "344000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "348000",
          "cells": {
            "15229:Skyrim.esm": "348000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "34c000",
          "cells": {
            "15229:Skyrim.esm": "34c000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "ghost",
          "skeleton"
        ],
        "2": [
          "draugr",
          "ghost",
          "skeleton"
        ],
        "3": [
          "draugr",
          "ghost",
          "warlock"
        ],
        "4": [
          "draugr",
          "spider",
          "ghost",
          "warlock"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        },
        "4": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        }
      }
    },
    {
      "name": "Moldering Ruins",
      "hold": "Whiterun",
      "design": "The designer's hold list, #9582",
      "location": "3cfd:Dawnguard.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "285d:Dawnguard.esm"
      ],
      "waysIn": {
        "2801:Dawnguard.esm": {
          "room": "285d:Dawnguard.esm",
          "pos": [
            3548.962646484375,
            5989.5947265625,
            7445.41064453125
          ],
          "rot": [
            0.0,
            0.0,
            -3.1415927410125732
          ]
        }
      },
      "copies": {
        "2": {
          "first": "350000",
          "cells": {
            "285d:Dawnguard.esm": "350000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "skeleton",
          "draugr",
          "ghost"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        }
      }
    },
    {
      "name": "Fellglow Keep",
      "hold": "Whiterun",
      "design": "The designer's hold list, #9582",
      "location": "19177:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "cells": [
        "15283:Skyrim.esm",
        "3ff10:Skyrim.esm"
      ],
      "waysIn": {
        "71aa3:Skyrim.esm": {
          "room": "15283:Skyrim.esm",
          "pos": [
            -1146.9998779296875,
            -230.9998779296875,
            369.7230529785156
          ],
          "rot": [
            0.0,
            -0.0,
            0.7853981852531433
          ]
        }
      },
      "waysOut": {
        "71ae6:Skyrim.esm": {
          "room": "3ff10:Skyrim.esm",
          "why": "the keep's front door, which opens into the middle floor past the cellars; inside, it leads out to the courtyard"
        },
        "71c05:Skyrim.esm": {
          "room": "3ff10:Skyrim.esm",
          "why": "the same front door once a quest of Skyrim's locks it"
        },
        "c9e20:Skyrim.esm": {
          "room": "3ff10:Skyrim.esm",
          "why": "the way down from the ring chamber, which nobody reaches: both doors up to it start switched off, and rubble stands in the hall"
        },
        "c9e21:Skyrim.esm": {
          "room": "3ff10:Skyrim.esm",
          "why": "the other way down from the ring chamber"
        }
      },
      "copies": {
        "2": {
          "first": "354000",
          "cells": {
            "15283:Skyrim.esm": "354000:Thornswood-Content.esp",
            "3ff10:Skyrim.esm": "354001:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "358000",
          "cells": {
            "15283:Skyrim.esm": "358000:Thornswood-Content.esp",
            "3ff10:Skyrim.esm": "358001:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "35c000",
          "cells": {
            "15283:Skyrim.esm": "35c000:Thornswood-Content.esp",
            "3ff10:Skyrim.esm": "35c001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton",
          "ghost",
          "skeever"
        ],
        "2": [
          "ghost",
          "skeleton",
          "draugr"
        ],
        "3": [
          "ghost",
          "skeleton",
          "draugr",
          "spider"
        ],
        "4": [
          "ghost",
          "skeleton",
          "draugr",
          "warlock",
          "atronach"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "4": {
          "word": "a ghost of the Caller",
          "base": "ThornswoodCallerGhost"
        }
      }
    },
    {
      "name": "Darkshade",
      "hold": "Whiterun",
      "design": "The designer's hold list, #9582",
      "location": "1915e:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "15296:Skyrim.esm"
      ],
      "waysIn": {
        "b6048:Skyrim.esm": {
          "room": "15296:Skyrim.esm",
          "pos": [
            -2023.90283203125,
            3572.53125,
            -1652.1455078125
          ],
          "rot": [
            0.0,
            -0.0,
            -3.0799930095672607
          ]
        }
      },
      "copies": {
        "2": {
          "first": "360000",
          "cells": {
            "15296:Skyrim.esm": "360000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "364000",
          "cells": {
            "15296:Skyrim.esm": "364000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "bandit"
        ],
        "2": [
          "bandit"
        ],
        "3": [
          "bandit"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        },
        "3": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Ustengrav",
      "hold": "Hjaalmarch",
      "design": "The designer's hold list, #9583",
      "location": "192bf:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "cells": [
        "270ab:Skyrim.esm",
        "152aa:Skyrim.esm"
      ],
      "waysIn": {
        "15d7b:Skyrim.esm": {
          "room": "270ab:Skyrim.esm",
          "pos": [
            -4358.294921875,
            2150.989990234375,
            505.8401184082031
          ],
          "rot": [
            0.0,
            -0.0,
            1.5707963705062866
          ]
        }
      },
      "copies": {
        "2": {
          "first": "368000",
          "cells": {
            "270ab:Skyrim.esm": "368000:Thornswood-Content.esp",
            "152aa:Skyrim.esm": "368001:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "36c000",
          "cells": {
            "270ab:Skyrim.esm": "36c000:Thornswood-Content.esp",
            "152aa:Skyrim.esm": "36c001:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "370000",
          "cells": {
            "270ab:Skyrim.esm": "370000:Thornswood-Content.esp",
            "152aa:Skyrim.esm": "370001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton",
          "draugr"
        ],
        "2": [
          "skeleton",
          "draugr",
          "spider"
        ],
        "3": [
          "skeleton",
          "draugr",
          "spider",
          "bandit"
        ],
        "4": [
          "skeleton",
          "draugr",
          "spider",
          "warlock",
          "bandit"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "4": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        }
      }
    },
    {
      "name": "Shrine of Mehrunes Dagon",
      "hold": "the Pale",
      "design": "The designer's hold list, #9584",
      "location": "240e6:Skyrim.esm",
      "tiers": [
        2,
        3,
        4,
        5
      ],
      "cells": [
        "2529e:Skyrim.esm"
      ],
      "waysIn": {
        "240ec:Skyrim.esm": {
          "room": "2529e:Skyrim.esm",
          "pos": [
            -128.0,
            -154.09228515625,
            63.999996185302734
          ],
          "rot": [
            0.0,
            -0.0,
            -3.1415927410125732
          ]
        }
      },
      "copies": {
        "3": {
          "first": "390000",
          "cells": {
            "2529e:Skyrim.esm": "390000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "394000",
          "cells": {
            "2529e:Skyrim.esm": "394000:Thornswood-Content.esp"
          }
        },
        "5": {
          "first": "398000",
          "cells": {
            "2529e:Skyrim.esm": "398000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "2": [
          "mythic-dawn"
        ],
        "3": [
          "dremora",
          "mythic-dawn"
        ],
        "4": [
          "dremora",
          "mythic-dawn"
        ],
        "5": [
          "dremora",
          "mythic-dawn"
        ]
      },
      "bosses": {
        "2": {
          "word": "a Mythic Dawn master",
          "base": "ThornswoodMythicDawnMaster"
        },
        "3": {
          "word": "a Dremora lord",
          "base": "ThornswoodDremoraLord"
        },
        "4": {
          "word": "a Dremora lord",
          "base": "ThornswoodDremoraLord"
        },
        "5": {
          "word": "Mehrunes Dagon",
          "base": "ThornswoodMehrunesDagon"
        }
      },
      "opened": {
        "240ec:Skyrim.esm": "The shrine's only door, which Skyrim keeps locked with a key only its own quest gives, so nobody could get in (#9584)."
      }
    },
    {
      "name": "Wreck of the Brinehammer",
      "hold": "the Pale",
      "design": "The designer's hold list, #9584",
      "location": "192a0:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "94322:Skyrim.esm"
      ],
      "waysIn": {
        "56c25:Skyrim.esm": {
          "room": "94322:Skyrim.esm",
          "pos": [
            2893.450439453125,
            964.257080078125,
            10514.337890625
          ],
          "rot": [
            0.0,
            -0.0,
            2.4831936359405518
          ]
        },
        "94483:Skyrim.esm": {
          "room": "94322:Skyrim.esm",
          "pos": [
            1500.612548828125,
            2519.28369140625,
            10611.5751953125
          ],
          "rot": [
            0.0,
            -0.0,
            -0.7499977350234985
          ]
        },
        "94bd0:Skyrim.esm": {
          "room": "94322:Skyrim.esm",
          "pos": [
            1326.194580078125,
            2366.227783203125,
            10511.23046875
          ],
          "rot": [
            0.0,
            -0.0,
            -0.7499982714653015
          ]
        }
      },
      "copies": {
        "2": {
          "first": "39c000",
          "cells": {
            "94322:Skyrim.esm": "39c000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "3a0000",
          "cells": {
            "94322:Skyrim.esm": "3a0000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "mudcrab"
        ],
        "2": [
          "mudcrab",
          "skeever"
        ],
        "3": [
          "mudcrab",
          "skeever",
          "horker"
        ]
      },
      "bossChest": {
        "ref": "95648:Skyrim.esm",
        "base": "2064f:Skyrim.esm",
        "why": "The chest at the end, which Skyrim does not mark as one."
      }
    },
    {
      "name": "High Gate Ruins",
      "hold": "the Pale",
      "design": "The designer's hold list, #9584",
      "location": "19195:Skyrim.esm",
      "tiers": [
        2,
        3
      ],
      "cells": [
        "15262:Skyrim.esm",
        "2f83e:Skyrim.esm",
        "2f83d:Skyrim.esm"
      ],
      "waysIn": {
        "15e03:Skyrim.esm": {
          "room": "15262:Skyrim.esm",
          "pos": [
            252.36541748046875,
            -560.2540893554688,
            0.00018310546875
          ],
          "rot": [
            0.0,
            -0.0,
            5.960465188081798e-08
          ]
        }
      },
      "copies": {
        "3": {
          "first": "3a4000",
          "cells": {
            "15262:Skyrim.esm": "3a4000:Thornswood-Content.esp",
            "2f83e:Skyrim.esm": "3a4001:Thornswood-Content.esp",
            "2f83d:Skyrim.esm": "3a4002:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "2": [
          "draugr",
          "skeleton",
          "ghost"
        ],
        "3": [
          "draugr",
          "skeleton",
          "ghost",
          "warlock"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        }
      }
    },
    {
      "name": "Dawnstar Sanctuary",
      "hold": "the Pale",
      "design": "The designer's hold list, #9584",
      "location": "19429:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4,
        5
      ],
      "cells": [
        "193ee:Skyrim.esm"
      ],
      "waysIn": {
        "1951a:Skyrim.esm": {
          "room": "193ee:Skyrim.esm",
          "pos": [
            1938.9210205078125,
            2220.873046875,
            6272.0
          ],
          "rot": [
            0.0,
            -0.0,
            1.3207966089248657
          ]
        }
      },
      "waysOut": {
        "84b2d:Skyrim.esm": {
          "room": "193ee:Skyrim.esm",
          "why": "the hole in the roof that a quest of Skyrim's opens; inside, it leads out to the hill"
        }
      },
      "copies": {
        "2": {
          "first": "3a8000",
          "cells": {
            "193ee:Skyrim.esm": "3a8000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "3ac000",
          "cells": {
            "193ee:Skyrim.esm": "3ac000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "3b0000",
          "cells": {
            "193ee:Skyrim.esm": "3b0000:Thornswood-Content.esp"
          }
        },
        "5": {
          "first": "3b4000",
          "cells": {
            "193ee:Skyrim.esm": "3b4000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "assassin"
        ],
        "3": [
          "assassin",
          "legion"
        ],
        "4": [
          "assassin",
          "legion",
          "thalmor"
        ],
        "5": [
          "assassin",
          "legion",
          "thalmor",
          "deserter-scaled"
        ]
      },
      "bosses": {
        "2": {
          "word": "a rogue assassin leader",
          "base": "ThornswoodRogueAssassinLeader"
        },
        "3": {
          "word": "a rogue assassin leader",
          "base": "ThornswoodRogueAssassinLeader"
        },
        "4": {
          "word": "an Imperial Legion officer",
          "base": "ThornswoodLegionOfficer"
        },
        "5": {
          "word": "an Imperial Legion officer",
          "base": "ThornswoodLegionOfficer"
        }
      },
      "plainChests": {
        "e8a68:Skyrim.esm": {
          "base": "3ac21:Skyrim.esm",
          "why": "A chest off the main hall. The end chest is the one Skyrim marks."
        }
      },
      "opened": {
        "1951a:Skyrim.esm": "The Black Door, the sanctuary's way in from the shore, which Skyrim keeps switched off until its own quest opens it (#9584)."
      },
      "takenOut": {
        "19517:Skyrim.esm": "The talking Black Door that stands in the same place until Skyrim's quest swaps it for the door that opens (#9584)."
      }
    },
    {
      "name": "Yngvild",
      "hold": "the Pale",
      "design": "The designer's hold list, #9584",
      "location": "192ca:Skyrim.esm",
      "tiers": [
        2,
        3
      ],
      "cells": [
        "151f4:Skyrim.esm",
        "227b9:Skyrim.esm"
      ],
      "waysIn": {
        "15edc:Skyrim.esm": {
          "room": "151f4:Skyrim.esm",
          "pos": [
            -9174.9697265625,
            5314.74267578125,
            3526.3828125
          ],
          "rot": [
            0.0,
            0.0,
            -3.1415908336639404
          ]
        }
      },
      "copies": {
        "3": {
          "first": "3b8000",
          "cells": {
            "151f4:Skyrim.esm": "3b8000:Thornswood-Content.esp",
            "227b9:Skyrim.esm": "3b8001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "2": [
          "skeleton",
          "skeever",
          "draugr"
        ],
        "3": [
          "skeleton",
          "skeever",
          "draugr",
          "ghost"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        }
      }
    },
    {
      "name": "Duskglow Crevice",
      "hold": "the Pale",
      "design": "The designer's hold list, #9584",
      "location": "19172:Skyrim.esm",
      "tiers": [
        2
      ],
      "cells": [
        "15290:Skyrim.esm"
      ],
      "holds": {
        "2": [
          28,
          28
        ]
      },
      "copies": {},
      "enemies": {
        "2": [
          "skeever"
        ]
      }
    },
    {
      "name": "Irkngthand",
      "hold": "the Pale",
      "design": "The designer's hold list, #9584",
      "location": "1919d:Skyrim.esm",
      "tiers": [
        2,
        3
      ],
      "cells": [
        "52cb5:Skyrim.esm",
        "7614c:Skyrim.esm",
        "527f2:Skyrim.esm"
      ],
      "waysIn": {
        "60777:Skyrim.esm": {
          "room": "52cb5:Skyrim.esm",
          "pos": [
            -12977.3203125,
            -9235.623046875,
            -8608.0
          ],
          "rot": [
            0.0,
            0.0,
            1.5707964897155762
          ]
        }
      },
      "copies": {
        "3": {
          "first": "3d0000",
          "cells": {
            "52cb5:Skyrim.esm": "3d0000:Thornswood-Content.esp",
            "7614c:Skyrim.esm": "3d0001:Thornswood-Content.esp",
            "527f2:Skyrim.esm": "3d0002:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "2": [
          "bandit",
          "skeever"
        ],
        "3": [
          "dwarven",
          "falmer",
          "spider"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        },
        "3": {
          "word": "a Falmer warlord",
          "base": "3e082:Skyrim.esm"
        }
      },
      "plainChests": {
        "bb1c6:Skyrim.esm": {
          "base": "3ac21:Skyrim.esm",
          "why": "The bandits' chest near the way in. The end chest is the one in the last hall."
        },
        "c745a:Skyrim.esm": {
          "base": "2069a:Skyrim.esm",
          "why": "A side chest of the last hall, which holds the end chest too."
        }
      },
      "opened": {
        "60777:Skyrim.esm": "The ruin's front door, which Skyrim keeps locked with no key until a quest of the Thieves Guild (#9584)."
      }
    },
    {
      "name": "Shrouded Grove",
      "hold": "the Pale",
      "design": "The designer's hold list, #9584",
      "location": "192a6:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "15215:Skyrim.esm"
      ],
      "waysIn": {
        "15e9a:Skyrim.esm": {
          "room": "15215:Skyrim.esm",
          "pos": [
            -305.9479675292969,
            -154.39089965820312,
            -215.06069946289062
          ],
          "rot": [
            0.0,
            -0.0,
            0.7853981852531433
          ]
        }
      },
      "copies": {
        "2": {
          "first": "3d4000",
          "cells": {
            "15215:Skyrim.esm": "3d4000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "3d8000",
          "cells": {
            "15215:Skyrim.esm": "3d8000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "timber-wolf"
        ],
        "2": [
          "timber-wolf",
          "cave-bear"
        ],
        "3": [
          "spriggan",
          "cave-bear",
          "timber-wolf"
        ]
      },
      "bosses": {
        "2": {
          "word": "a spriggan",
          "base": "23ab9:Skyrim.esm"
        },
        "3": {
          "word": "a spriggan matron",
          "base": "f3905:Skyrim.esm"
        }
      }
    },
    {
      "name": "Volunruud",
      "hold": "the Pale",
      "design": "The designer's hold list, #9584",
      "location": "192c3:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "cells": [
        "151fb:Skyrim.esm",
        "2031a:Skyrim.esm"
      ],
      "waysIn": {
        "15e05:Skyrim.esm": {
          "room": "151fb:Skyrim.esm",
          "pos": [
            718.6843872070312,
            -4099.095703125,
            330.98468017578125
          ],
          "rot": [
            0.0,
            0.0,
            -0.30840253829956055
          ]
        }
      },
      "copies": {
        "2": {
          "first": "3dc000",
          "cells": {
            "151fb:Skyrim.esm": "3dc000:Thornswood-Content.esp",
            "2031a:Skyrim.esm": "3dc001:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "3e0000",
          "cells": {
            "151fb:Skyrim.esm": "3e0000:Thornswood-Content.esp",
            "2031a:Skyrim.esm": "3e0001:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "3e4000",
          "cells": {
            "151fb:Skyrim.esm": "3e4000:Thornswood-Content.esp",
            "2031a:Skyrim.esm": "3e4001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "skeleton",
          "draugr"
        ],
        "3": [
          "skeleton",
          "draugr",
          "ghost"
        ],
        "4": [
          "skeleton",
          "draugr",
          "ghost"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "4": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        }
      }
    },
    {
      "name": "Rockwallow Mine",
      "hold": "the Pale",
      "design": "The designer's hold list, #9584",
      "location": "2e770:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "2e760:Skyrim.esm"
      ],
      "waysIn": {
        "2e762:Skyrim.esm": {
          "room": "2e760:Skyrim.esm",
          "pos": [
            -672.6660766601562,
            843.6467895507812,
            44.95587158203125
          ],
          "rot": [
            0.0,
            0.0,
            2.356194496154785
          ]
        }
      },
      "copies": {
        "2": {
          "first": "3e8000",
          "cells": {
            "2e760:Skyrim.esm": "3e8000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "orc"
        ],
        "2": [
          "orc"
        ]
      },
      "bosses": {
        "2": {
          "word": "an orc chief",
          "base": "e8b1f:Skyrim.esm"
        }
      }
    },
    {
      "name": "Lost Valkygg",
      "hold": "the Pale",
      "design": "The designer's hold list, #9584",
      "location": "19262:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "1cdd3:Skyrim.esm"
      ],
      "waysIn": {
        "1d437:Skyrim.esm": {
          "room": "1cdd3:Skyrim.esm",
          "pos": [
            -7570.88916015625,
            45654.32421875,
            4091.264404296875
          ],
          "rot": [
            0.0,
            0.0,
            9.5367431640625e-07
          ]
        }
      },
      "waysOut": {
        "1d43b:Skyrim.esm": {
          "room": "1cdd3:Skyrim.esm",
          "why": "the lower door, below the last hall; inside, it leads out"
        }
      },
      "copies": {
        "2": {
          "first": "3ec000",
          "cells": {
            "1cdd3:Skyrim.esm": "3ec000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton",
          "skeever"
        ],
        "2": [
          "draugr",
          "skeleton",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        }
      }
    },
    {
      "name": "Southfringe Sanctum",
      "hold": "Falkreath",
      "design": "The designer's hold list, #9585",
      "location": "1914c:Skyrim.esm",
      "tiers": [
        2,
        3
      ],
      "cells": [
        "20bfe:Skyrim.esm"
      ],
      "waysIn": {
        "15d6b:Skyrim.esm": {
          "room": "20bfe:Skyrim.esm",
          "pos": [
            144791.0625,
            -68095.3828125,
            9521.9970703125
          ],
          "rot": [
            0.0,
            -0.0,
            -1.4499984979629517
          ]
        }
      },
      "copies": {
        "3": {
          "first": "3f0000",
          "cells": {
            "20bfe:Skyrim.esm": "3f0000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "2": [
          "draugr",
          "skeleton"
        ],
        "3": [
          "draugr",
          "skeleton",
          "ghost"
        ]
      },
      "bosses": {
        "2": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        },
        "3": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        }
      }
    },
    {
      "name": "North Skybound Watch",
      "hold": "Falkreath",
      "design": "The designer's hold list, #9585",
      "location": "4b679:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "47817:Skyrim.esm"
      ],
      "waysIn": {
        "485a6:Skyrim.esm": {
          "room": "47817:Skyrim.esm",
          "pos": [
            -3008.153564453125,
            -12130.2978515625,
            -641.8363647460938
          ],
          "rot": [
            0.0,
            -0.0,
            1.541595220565796
          ]
        },
        "49056:Skyrim.esm": {
          "room": "47817:Skyrim.esm",
          "pos": [
            0.0,
            1504.0,
            256.0
          ],
          "rot": [
            0.0,
            -0.0,
            3.092390775680542
          ]
        }
      },
      "copies": {
        "2": {
          "first": "3f4000",
          "cells": {
            "47817:Skyrim.esm": "3f4000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "3f8000",
          "cells": {
            "47817:Skyrim.esm": "3f8000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "bandit"
        ],
        "2": [
          "bandit",
          "warlock"
        ],
        "3": [
          "bandit",
          "warlock"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        },
        "3": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        }
      }
    },
    {
      "name": "Greywater Grotto",
      "hold": "Falkreath",
      "design": "The designer's hold list, #9585",
      "location": "1918c:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "1526b:Skyrim.esm"
      ],
      "waysIn": {
        "15df1:Skyrim.esm": {
          "room": "1526b:Skyrim.esm",
          "pos": [
            -1311.1575927734375,
            1177.9730224609375,
            -223.85482788085938
          ],
          "rot": [
            0.0,
            -0.0,
            2.851593017578125
          ]
        }
      },
      "copies": {
        "2": {
          "first": "3fc000",
          "cells": {
            "1526b:Skyrim.esm": "3fc000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "400000",
          "cells": {
            "1526b:Skyrim.esm": "400000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "timber-wolf"
        ],
        "2": [
          "wolf"
        ],
        "3": [
          "icewraith",
          "bear",
          "sabrecat"
        ]
      }
    },
    {
      "name": "Bloodlet Throne",
      "hold": "Falkreath",
      "design": "The designer's hold list, #9585",
      "location": "16f85:Skyrim.esm",
      "tiers": [
        3,
        4
      ],
      "cells": [
        "16ea1:Skyrim.esm"
      ],
      "waysIn": {
        "16eb1:Skyrim.esm": {
          "room": "16ea1:Skyrim.esm",
          "pos": [
            1023.8604736328125,
            -1890.3897705078125,
            1032.9853515625
          ],
          "rot": [
            0.0,
            -0.0,
            0.04159554839134216
          ]
        }
      },
      "copies": {
        "4": {
          "first": "404000",
          "cells": {
            "16ea1:Skyrim.esm": "404000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "3": [
          "vampire",
          "warlock"
        ],
        "4": [
          "vampire",
          "warlock"
        ]
      },
      "bosses": {
        "3": {
          "word": "a master vampire",
          "base": "2f9e2:Skyrim.esm"
        },
        "4": {
          "word": "a master vampire",
          "base": "2f9e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Bonechill Passage",
      "hold": "Falkreath",
      "design": "The designer's hold list, #9585",
      "location": "fda46:Skyrim.esm",
      "tiers": [
        2,
        3,
        4
      ],
      "cells": [
        "3538d:Skyrim.esm"
      ],
      "waysIn": {
        "5fc0e:Skyrim.esm": {
          "room": "3538d:Skyrim.esm",
          "pos": [
            31.817317962646484,
            513.9214477539062,
            -98.98882293701172
          ],
          "rot": [
            0.0,
            0.0,
            0.0
          ]
        },
        "5fc1f:Skyrim.esm": {
          "room": "3538d:Skyrim.esm",
          "pos": [
            -5094.33544921875,
            1056.43212890625,
            1356.826416015625
          ],
          "rot": [
            0.0,
            0.0,
            1.1373989582061768
          ]
        }
      },
      "copies": {
        "3": {
          "first": "408000",
          "cells": {
            "3538d:Skyrim.esm": "408000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "40c000",
          "cells": {
            "3538d:Skyrim.esm": "40c000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "2": [
          "wolf"
        ],
        "3": [
          "icewraith",
          "bear",
          "sabrecat"
        ],
        "4": [
          "icewraith",
          "bear",
          "sabrecat",
          "frost-troll"
        ]
      }
    },
    {
      "name": "Halldir's Cairn",
      "hold": "Falkreath",
      "design": "The designer's hold list, #9585",
      "location": "19192:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "cells": [
        "15265:Skyrim.esm"
      ],
      "waysIn": {
        "15dfd:Skyrim.esm": {
          "room": "15265:Skyrim.esm",
          "pos": [
            -736.0,
            1935.8232421875,
            -513.4904174804688
          ],
          "rot": [
            0.0,
            -0.0,
            -3.0999960899353027
          ]
        }
      },
      "copies": {
        "2": {
          "first": "410000",
          "cells": {
            "15265:Skyrim.esm": "410000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "414000",
          "cells": {
            "15265:Skyrim.esm": "414000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "418000",
          "cells": {
            "15265:Skyrim.esm": "418000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "ghost",
          "skeleton"
        ],
        "2": [
          "draugr",
          "ghost",
          "skeleton"
        ],
        "3": [
          "draugr",
          "skeleton",
          "ghost",
          "wisp"
        ],
        "4": [
          "draugr",
          "skeleton",
          "ghost",
          "wisp"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a wispmother",
          "base": "23abd:Skyrim.esm"
        },
        "4": {
          "word": "a wispmother and Halldir's ghost",
          "base": "64b1c:Skyrim.esm",
          "with": [
            {
              "base": "23abd:Skyrim.esm"
            }
          ]
        }
      }
    },
    {
      "name": "Knifepoint Ridge",
      "hold": "Falkreath",
      "design": "The designer's hold list, #9585",
      "location": "8e1b7:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "cells": [
        "79f9f:Skyrim.esm"
      ],
      "waysIn": {
        "7a1b4:Skyrim.esm": {
          "room": "79f9f:Skyrim.esm",
          "pos": [
            808.6287841796875,
            4646.8486328125,
            7386.4453125
          ],
          "rot": [
            -1.4993993602274713e-08,
            -9.03258410289709e-07,
            1.5873947143554688
          ]
        }
      },
      "copies": {
        "2": {
          "first": "41c000",
          "cells": {
            "79f9f:Skyrim.esm": "41c000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "420000",
          "cells": {
            "79f9f:Skyrim.esm": "420000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "424000",
          "cells": {
            "79f9f:Skyrim.esm": "424000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "boethian"
        ],
        "2": [
          "boethian"
        ],
        "3": [
          "boethian"
        ],
        "4": [
          "boethian"
        ]
      },
      "bosses": {
        "2": {
          "word": "a priest of Boethiah",
          "base": "ThornswoodBoethiahPriest"
        },
        "3": {
          "word": "a priest of Boethiah",
          "base": "ThornswoodBoethiahPriest"
        },
        "4": {
          "word": "a priest of Boethiah",
          "base": "ThornswoodBoethiahPriest"
        }
      },
      "plainChests": {
        "a162e:Skyrim.esm": {
          "base": "3ac21:Skyrim.esm",
          "why": "A chest on the way in. The end chest is the one Skyrim marks, beside the boss."
        }
      }
    },
    {
      "name": "Moss Mother Cavern",
      "hold": "Falkreath",
      "design": "The designer's hold list, #9585",
      "location": "1927e:Skyrim.esm",
      "tiers": [
        1,
        2,
        3,
        4
      ],
      "cells": [
        "1e49d:Skyrim.esm"
      ],
      "waysIn": {
        "15e4d:Skyrim.esm": {
          "room": "1e49d:Skyrim.esm",
          "pos": [
            -55545.29296875,
            -51327.0234375,
            2419.02294921875
          ],
          "rot": [
            0.0,
            -0.0,
            0.9840517640113831
          ]
        }
      },
      "copies": {
        "2": {
          "first": "428000",
          "cells": {
            "1e49d:Skyrim.esm": "428000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "42c000",
          "cells": {
            "1e49d:Skyrim.esm": "42c000:Thornswood-Content.esp"
          }
        },
        "4": {
          "first": "430000",
          "cells": {
            "1e49d:Skyrim.esm": "430000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "timber-wolf"
        ],
        "2": [
          "brown-bear"
        ],
        "3": [
          "brown-bear",
          "cave-bear"
        ],
        "4": [
          "cave-bear",
          "brown-bear"
        ]
      }
    },
    {
      "name": "Ancestor Glade",
      "hold": "Falkreath",
      "design": "The designer's hold list, #9585",
      "location": "3583:Dawnguard.esm",
      "tiers": [
        4,
        5
      ],
      "cells": [
        "48c7:Dawnguard.esm"
      ],
      "waysIn": {
        "48d7:Dawnguard.esm": {
          "room": "48c7:Dawnguard.esm",
          "pos": [
            1069.55126953125,
            -5623.06396484375,
            1346.62109375
          ],
          "rot": [
            0.0,
            0.0,
            0.029204130172729492
          ]
        }
      },
      "copies": {
        "5": {
          "first": "434000",
          "cells": {
            "48c7:Dawnguard.esm": "434000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "4": [
          "spriggan"
        ],
        "5": [
          "spriggan"
        ]
      },
      "bosses": {
        "4": {
          "word": "a spriggan earth mother",
          "base": "13b74:Dawnguard.esm"
        },
        "5": {
          "word": "a spriggan earth mother",
          "base": "13b74:Dawnguard.esm"
        }
      }
    },
    {
      "name": "Ansilvund",
      "hold": "Eastmarch",
      "location": "1bdfd:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "152c0:Skyrim.esm",
        "1f358:Skyrim.esm"
      ],
      "waysIn": {
        "15d54:Skyrim.esm": {
          "room": "152c0:Skyrim.esm",
          "pos": [
            264.5569152832031,
            -1424.9644775390625,
            405.9566650390625
          ],
          "rot": [
            0.0,
            -0.0,
            0.0
          ]
        }
      },
      "copies": {
        "2": {
          "first": "438000",
          "cells": {
            "152c0:Skyrim.esm": "438000:Thornswood-Content.esp",
            "1f358:Skyrim.esm": "438001:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "43c000",
          "cells": {
            "152c0:Skyrim.esm": "43c000:Thornswood-Content.esp",
            "1f358:Skyrim.esm": "43c001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "draugr",
          "skeleton"
        ],
        "3": [
          "draugr",
          "skeleton",
          "warlock"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        }
      },
      "notBoss": {
        "10f900:Skyrim.esm": "Skyrim switches this one on only for its own quest; the other stands here already."
      },
      "plainChests": {
        "3d9eb:Skyrim.esm": {
          "base": "20670:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        }
      }
    },
    {
      "name": "Cragslane Cavern",
      "hold": "Eastmarch",
      "location": "19159:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "152a5:Skyrim.esm"
      ],
      "waysIn": {
        "15d89:Skyrim.esm": {
          "room": "152a5:Skyrim.esm",
          "pos": [
            2829.889404296875,
            62.51987075805664,
            -3345.735595703125
          ],
          "rot": [
            0.0,
            -0.0,
            -3.141592502593994
          ]
        }
      },
      "copies": {
        "2": {
          "first": "440000",
          "cells": {
            "152a5:Skyrim.esm": "440000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "timber-wolf"
        ],
        "2": [
          "bandit",
          "timber-wolf"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Cragwallow Slope",
      "hold": "Eastmarch",
      "location": "1915a:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "152a8:Skyrim.esm"
      ],
      "waysIn": {
        "15d8b:Skyrim.esm": {
          "room": "152a8:Skyrim.esm",
          "pos": [
            -2768.0,
            1779.0,
            1230.936767578125
          ],
          "rot": [
            0.0,
            0.0,
            1.5707963705062866
          ]
        }
      },
      "copies": {
        "2": {
          "first": "444000",
          "cells": {
            "152a8:Skyrim.esm": "444000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "warlock",
          "atronach",
          "skeleton"
        ]
      },
      "bosses": {
        "2": {
          "word": "a warlock",
          "base": "e0ffe:Skyrim.esm",
          "ambush": "e221b:Skyrim.esm"
        }
      }
    },
    {
      "name": "Cronvangr Cave",
      "hold": "Eastmarch",
      "location": "1915b:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "152a7:Skyrim.esm",
        "2d5d1:Skyrim.esm"
      ],
      "waysIn": {
        "15d8d:Skyrim.esm": {
          "room": "152a7:Skyrim.esm",
          "pos": [
            -1121.249267578125,
            -527.1143188476562,
            -71.19208526611328
          ],
          "rot": [
            0.0,
            -0.0,
            4.4703489265884855e-07
          ]
        }
      },
      "copies": {
        "2": {
          "first": "448000",
          "cells": {
            "152a7:Skyrim.esm": "448000:Thornswood-Content.esp",
            "2d5d1:Skyrim.esm": "448001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "spider"
        ],
        "2": [
          "vampire",
          "spider"
        ]
      },
      "bosses": {
        "2": {
          "word": "a master vampire",
          "base": "2f9e2:Skyrim.esm"
        }
      },
      "bossChest": {
        "ref": "4706c:Skyrim.esm",
        "base": "20664:Skyrim.esm",
        "why": "The chest at the end, which Skyrim does not mark as one."
      },
      "plainChests": {
        "29d72:Skyrim.esm": {
          "base": "3fa7d:Skyrim.esm",
          "why": "A spider egg sac Skyrim marks as a boss chest, which takes no lock."
        }
      }
    },
    {
      "name": "Gallows Rock",
      "hold": "Eastmarch",
      "location": "19187:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "15273:Skyrim.esm"
      ],
      "waysIn": {
        "15de5:Skyrim.esm": {
          "room": "15273:Skyrim.esm",
          "pos": [
            4869.92529296875,
            2930.562744140625,
            515.1884155273438
          ],
          "rot": [
            0.0,
            -0.0,
            -3.141592502593994
          ]
        }
      },
      "copies": {
        "2": {
          "first": "44c000",
          "cells": {
            "15273:Skyrim.esm": "44c000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "450000",
          "cells": {
            "15273:Skyrim.esm": "450000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "silverhand",
          "skeever"
        ],
        "3": [
          "silverhand",
          "feral-werewolf",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a Silver Hand leader",
          "base": "a9548:Skyrim.esm"
        },
        "3": {
          "word": "a hunting werewolf",
          "base": "ThornswoodHuntingWerewolf"
        }
      },
      "notBoss": {
        "2516d:Skyrim.esm": "Skyrim switches this one on only for its own quest; the other stands here already."
      },
      "plainChests": {
        "ecb18:Skyrim.esm": {
          "base": "3ac21:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        }
      }
    },
    {
      "name": "Lost Knife Cave",
      "hold": "Eastmarch",
      "location": "19267:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "15251:Skyrim.esm",
        "1a337:Skyrim.esm"
      ],
      "waysIn": {
        "15e21:Skyrim.esm": {
          "room": "15251:Skyrim.esm",
          "pos": [
            3729.859130859375,
            -2208.710693359375,
            -1551.5755615234375
          ],
          "rot": [
            0.0,
            -0.0,
            1.7484555314695172e-07
          ]
        }
      },
      "copies": {
        "2": {
          "first": "454000",
          "cells": {
            "15251:Skyrim.esm": "454000:Thornswood-Content.esp",
            "1a337:Skyrim.esm": "454001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "bandit",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      },
      "plainChests": {
        "eb213:Skyrim.esm": {
          "base": "3ac21:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        }
      }
    },
    {
      "name": "Snapleg Cave",
      "hold": "Eastmarch",
      "location": "192ae:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "67f2a:Skyrim.esm"
      ],
      "waysIn": {
        "68095:Skyrim.esm": {
          "room": "67f2a:Skyrim.esm",
          "pos": [
            18.203125,
            5516.75,
            -1132.7603759765625
          ],
          "rot": [
            0.0,
            -0.0,
            3.0831894874572754
          ]
        }
      },
      "copies": {
        "2": {
          "first": "458000",
          "cells": {
            "67f2a:Skyrim.esm": "458000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "witch",
          "spider",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a hagraven",
          "base": "23ab0:Skyrim.esm"
        }
      }
    },
    {
      "name": "Stony Creek Cave and Kagrenzel",
      "hold": "Eastmarch",
      "location": "233ee:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "52feb:Skyrim.esm",
        "4b8fb:Skyrim.esm"
      ],
      "waysIn": {
        "25402:Skyrim.esm": {
          "room": "52feb:Skyrim.esm",
          "pos": [
            4.017050743103027,
            3493.818115234375,
            23040.474609375
          ],
          "rot": [
            0.0,
            -0.0,
            -3.1415927410125732
          ]
        },
        "80e7c:Skyrim.esm": {
          "room": "4b8fb:Skyrim.esm",
          "pos": [
            -4617.7900390625,
            3701.735107421875,
            -1076.0479736328125
          ],
          "rot": [
            0.0,
            -0.0,
            -3.1415927410125732
          ]
        }
      },
      "copies": {
        "2": {
          "first": "45c000",
          "cells": {
            "52feb:Skyrim.esm": "45c000:Thornswood-Content.esp",
            "4b8fb:Skyrim.esm": "45c001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "bandit",
          "falmer",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a Falmer chief",
          "base": "3e082:Skyrim.esm",
          "ambush": "d6c20:Skyrim.esm"
        }
      },
      "notBoss": {
        "2356e:Skyrim.esm": "A Falmer Skyrim switches on for its own scene in Kagrenzel. The end chest and its boss are in Stony Creek Cave."
      },
      "plainChests": {
        "ef09a:Skyrim.esm": {
          "base": "2069a:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        },
        "2357a:Skyrim.esm": {
          "base": "20659:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        }
      }
    },
    {
      "name": "Uttering Hills Cave",
      "hold": "Eastmarch",
      "location": "192c0:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "7bc27:Skyrim.esm"
      ],
      "waysIn": {
        "7bc2f:Skyrim.esm": {
          "room": "7bc27:Skyrim.esm",
          "pos": [
            2402.98388671875,
            -2158.861083984375,
            893.401123046875
          ],
          "rot": [
            0.0,
            -0.0,
            0.041597310453653336
          ]
        }
      },
      "copies": {
        "2": {
          "first": "460000",
          "cells": {
            "7bc27:Skyrim.esm": "460000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "bandit",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      },
      "notBoss": {
        "7d67a:Skyrim.esm": "Skyrim switches this one on only for its own quest; the other stands here already."
      }
    },
    {
      "name": "Mzulft",
      "hold": "Eastmarch",
      "location": "19281:Skyrim.esm",
      "tiers": [
        3,
        4
      ],
      "cells": [
        "1523f:Skyrim.esm",
        "54b6f:Skyrim.esm",
        "54b70:Skyrim.esm",
        "af227:Skyrim.esm"
      ],
      "waysIn": {
        "15e53:Skyrim.esm": {
          "room": "1523f:Skyrim.esm",
          "pos": [
            -14144.0,
            -11232.0,
            -2048.0
          ],
          "rot": [
            0.0,
            0.0,
            1.570796251296997
          ]
        },
        "af247:Skyrim.esm": {
          "room": "af227:Skyrim.esm",
          "pos": [
            -362.0386962890625,
            0.0,
            0.0
          ],
          "rot": [
            0.0,
            -0.0,
            2.356194496154785
          ]
        }
      },
      "waysOut": {
        "55ef5:Skyrim.esm": {
          "room": "54b6f:Skyrim.esm",
          "why": "the back door of the Oculory, behind the last hall; inside, it leads out"
        }
      },
      "copies": {
        "4": {
          "first": "464000",
          "cells": {
            "1523f:Skyrim.esm": "464000:Thornswood-Content.esp",
            "54b6f:Skyrim.esm": "464001:Thornswood-Content.esp",
            "54b70:Skyrim.esm": "464002:Thornswood-Content.esp",
            "af227:Skyrim.esm": "464003:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "3": [
          "dwarven",
          "spider"
        ],
        "4": [
          "dwarven",
          "falmer",
          "chaurus"
        ]
      },
      "bosses": {
        "3": {
          "word": "a Dwarven centurion",
          "base": "10fce6:Skyrim.esm",
          "ambush": "10fce7:Skyrim.esm"
        },
        "4": {
          "word": "a Falmer warlord",
          "base": "3e082:Skyrim.esm"
        }
      },
      "notBoss": {
        "5e966:Skyrim.esm": "It stands in another hall than the end chest."
      },
      "bossChest": {
        "ref": "4023a:Skyrim.esm",
        "base": "20652:Skyrim.esm",
        "why": "The chest at the end, which Skyrim does not mark as one."
      }
    },
    {
      "name": "Broken Oar Grotto",
      "hold": "Haafingar",
      "location": "19153:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "ba599:Skyrim.esm"
      ],
      "waysIn": {
        "15d79:Skyrim.esm": {
          "room": "ba599:Skyrim.esm",
          "pos": [
            314.05047607421875,
            2673.91796875,
            7593.49658203125
          ],
          "rot": [
            0.0,
            -0.0,
            1.1847952604293823
          ]
        }
      },
      "copies": {
        "2": {
          "first": "468000",
          "cells": {
            "ba599:Skyrim.esm": "468000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "46c000",
          "cells": {
            "ba599:Skyrim.esm": "46c000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "mudcrab"
        ],
        "2": [
          "bandit",
          "mudcrab"
        ],
        "3": [
          "bandit",
          "warlock",
          "mudcrab"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        },
        "3": {
          "word": "a warlock",
          "base": "e0ffe:Skyrim.esm",
          "ambush": "e221b:Skyrim.esm"
        }
      },
      "plainChests": {
        "babb7:Skyrim.esm": {
          "base": "3ac21:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        },
        "74024:Skyrim.esm": {
          "base": "3ac21:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        }
      }
    },
    {
      "name": "Northwatch Keep",
      "hold": "Haafingar",
      "location": "19285:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "15235:Skyrim.esm"
      ],
      "waysIn": {
        "15e5b:Skyrim.esm": {
          "room": "15235:Skyrim.esm",
          "pos": [
            2335.353515625,
            -11811.9248046875,
            296.0
          ],
          "rot": [
            0.0,
            0.0,
            0.0
          ]
        }
      },
      "waysOut": {
        "4bce9:Skyrim.esm": {
          "room": "15235:Skyrim.esm",
          "why": "the locked back door; inside, it leads out"
        }
      },
      "copies": {
        "2": {
          "first": "470000",
          "cells": {
            "15235:Skyrim.esm": "470000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "thalmor",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a Thalmor commander",
          "base": "ThornswoodThalmorCommander"
        }
      }
    },
    {
      "name": "Pinemoon Cave",
      "hold": "Haafingar",
      "location": "19288:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "15231:Skyrim.esm"
      ],
      "waysIn": {
        "15e61:Skyrim.esm": {
          "room": "15231:Skyrim.esm",
          "pos": [
            2670.7822265625,
            -4359.4072265625,
            158.57623291015625
          ],
          "rot": [
            0.0,
            0.0,
            0.0
          ]
        }
      },
      "copies": {
        "2": {
          "first": "474000",
          "cells": {
            "15231:Skyrim.esm": "474000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "timber-wolf"
        ],
        "2": [
          "vampire",
          "timber-wolf"
        ]
      },
      "bosses": {
        "2": {
          "word": "a master vampire",
          "base": "2f9e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Ravenscar Hollow",
      "hold": "Haafingar",
      "location": "19291:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "a87c5:Skyrim.esm"
      ],
      "waysIn": {
        "15e73:Skyrim.esm": {
          "room": "a87c5:Skyrim.esm",
          "pos": [
            3501.09619140625,
            -554.8304443359375,
            8068.7109375
          ],
          "rot": [
            0.0,
            -0.0,
            0.05000017583370209
          ]
        }
      },
      "copies": {
        "2": {
          "first": "478000",
          "cells": {
            "a87c5:Skyrim.esm": "478000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "witch",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a hagraven",
          "base": "23ab0:Skyrim.esm"
        }
      },
      "notBoss": {
        "3d269:Skyrim.esm": "Skyrim marks more than one boss here; the place has one, which stands nearest its end chest.",
        "3d268:Skyrim.esm": "Skyrim marks more than one boss here; the place has one, which stands nearest its end chest.",
        "20477:Skyrim.esm": "Skyrim marks more than one boss here; the place has one, which stands nearest its end chest."
      }
    },
    {
      "name": "Potema's Catacombs",
      "hold": "Haafingar",
      "location": "1928c:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "68b99:Skyrim.esm",
        "261c6:Skyrim.esm",
        "263ef:Skyrim.esm"
      ],
      "waysIn": {
        "77077:Skyrim.esm": {
          "room": "68b99:Skyrim.esm",
          "pos": [
            -8677.3466796875,
            4914.505859375,
            -1862.01171875
          ],
          "rot": [
            0.0,
            0.0,
            -0.14999961853027344
          ]
        }
      },
      "waysOut": {
        "988dd:Skyrim.esm": {
          "room": "263ef:Skyrim.esm",
          "why": "the back door, behind the last hall; inside, it leads out"
        }
      },
      "endsAt": {
        "16a02:Skyrim.esm": "Solitude's Temple of the Divines, which the trapdoor leads into."
      },
      "copies": {
        "2": {
          "first": "47c000",
          "cells": {
            "68b99:Skyrim.esm": "47c000:Thornswood-Content.esp",
            "261c6:Skyrim.esm": "47c001:Thornswood-Content.esp",
            "263ef:Skyrim.esm": "47c002:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "480000",
          "cells": {
            "68b99:Skyrim.esm": "480000:Thornswood-Content.esp",
            "261c6:Skyrim.esm": "480001:Thornswood-Content.esp",
            "263ef:Skyrim.esm": "480002:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "draugr",
          "skeleton"
        ],
        "3": [
          "draugr",
          "vampire",
          "skeleton"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a master vampire",
          "base": "2f9e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Steepfall Burrow",
      "hold": "Haafingar",
      "location": "192b5:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "151f2:Skyrim.esm"
      ],
      "waysIn": {
        "15eb6:Skyrim.esm": {
          "room": "151f2:Skyrim.esm",
          "pos": [
            -905.4977416992188,
            -1958.0640869140625,
            -838.4583740234375
          ],
          "rot": [
            0.0,
            -0.0,
            1.5500003099441528
          ]
        }
      },
      "waysOut": {
        "f4d09:Skyrim.esm": {
          "room": "151f2:Skyrim.esm",
          "why": "the upper door; inside, it leads out"
        }
      },
      "copies": {
        "2": {
          "first": "484000",
          "cells": {
            "151f2:Skyrim.esm": "484000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "wolf"
        ],
        "2": [
          "frost-troll",
          "wolf"
        ]
      },
      "bosses": {
        "2": {
          "word": "a frost troll",
          "base": "23abb:Skyrim.esm",
          "ambush": "f4c90:Skyrim.esm"
        }
      },
      "notBoss": {
        "f4e32:Skyrim.esm": "Skyrim marks more than one boss here; the place has one, which stands nearest its end chest."
      }
    },
    {
      "name": "Wolfskull Cave",
      "hold": "Haafingar",
      "location": "192c8:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "151f6:Skyrim.esm",
        "ac5d2:Skyrim.esm"
      ],
      "waysIn": {
        "15ed8:Skyrim.esm": {
          "room": "151f6:Skyrim.esm",
          "pos": [
            80.75115966796875,
            -871.2151489257812,
            566.1121215820312
          ],
          "rot": [
            0.0,
            -0.0,
            0.3500014543533325
          ]
        }
      },
      "copies": {
        "2": {
          "first": "488000",
          "cells": {
            "151f6:Skyrim.esm": "488000:Thornswood-Content.esp",
            "ac5d2:Skyrim.esm": "488001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "warlock",
          "draugr",
          "skeleton"
        ]
      },
      "bosses": {
        "2": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        }
      },
      "notBoss": {
        "addcc:Skyrim.esm": "A bandit by the way in, far from the end chest."
      },
      "bossChest": {
        "ref": "85c69:Skyrim.esm",
        "base": "2065d:Skyrim.esm",
        "why": "The chest at the end, which Skyrim does not mark as one."
      },
      "plainChests": {
        "83836:Skyrim.esm": {
          "base": "3ac21:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        }
      }
    },
    {
      "name": "Shadowgreen Cavern",
      "hold": "Haafingar",
      "location": "1929c:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "2a9d8:Skyrim.esm"
      ],
      "waysIn": {
        "15e88:Skyrim.esm": {
          "room": "2a9d8:Skyrim.esm",
          "pos": [
            4875.39404296875,
            5424.4111328125,
            1793.766845703125
          ],
          "rot": [
            0.0,
            0.0,
            -0.4999978542327881
          ]
        }
      },
      "copies": {
        "2": {
          "first": "48c000",
          "cells": {
            "2a9d8:Skyrim.esm": "48c000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "timber-wolf"
        ],
        "2": [
          "spriggan",
          "timber-wolf"
        ]
      },
      "bosses": {
        "2": {
          "word": "a spriggan matron",
          "base": "f3905:Skyrim.esm"
        }
      },
      "notBoss": {
        "85410:Skyrim.esm": "Skyrim marks more than one boss here; the place has one, which stands nearest its end chest.",
        "85413:Skyrim.esm": "Skyrim marks more than one boss here; the place has one, which stands nearest its end chest.",
        "8540d:Skyrim.esm": "Skyrim marks more than one boss here; the place has one, which stands nearest its end chest.",
        "85407:Skyrim.esm": "Skyrim marks more than one boss here; the place has one, which stands nearest its end chest."
      },
      "plainChests": {
        "f39ad:Skyrim.esm": {
          "base": "3ac21:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        }
      }
    },
    {
      "name": "Volskygge",
      "hold": "Haafingar",
      "location": "192c2:Skyrim.esm",
      "tiers": [
        3,
        4
      ],
      "cells": [
        "151fc:Skyrim.esm",
        "2471a:Skyrim.esm"
      ],
      "waysIn": {
        "15ecc:Skyrim.esm": {
          "room": "151fc:Skyrim.esm",
          "pos": [
            -6696.2001953125,
            2940.254638671875,
            576.0
          ],
          "rot": [
            0.0,
            -0.0,
            1.5707967281341553
          ]
        }
      },
      "waysOut": {
        "25333:Skyrim.esm": {
          "room": "2471a:Skyrim.esm",
          "why": "the door on the mountain top, behind the last hall; inside, it leads out"
        }
      },
      "copies": {
        "4": {
          "first": "490000",
          "cells": {
            "151fc:Skyrim.esm": "490000:Thornswood-Content.esp",
            "2471a:Skyrim.esm": "490001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "3": [
          "draugr",
          "spider",
          "bandit"
        ],
        "4": [
          "draugr",
          "spider",
          "skeleton"
        ]
      },
      "bosses": {
        "3": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        },
        "4": {
          "word": "a dragon priest",
          "base": "2025c:Skyrim.esm"
        }
      }
    },
    {
      "name": "Bleakcoast Cave",
      "hold": "Winterhold",
      "location": "18eea:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "152ba:Skyrim.esm"
      ],
      "waysIn": {
        "15d5d:Skyrim.esm": {
          "room": "152ba:Skyrim.esm",
          "pos": [
            45.077301025390625,
            1189.3311767578125,
            -1044.580810546875
          ],
          "rot": [
            0.0,
            -0.0,
            -1.570796251296997
          ]
        }
      },
      "copies": {
        "2": {
          "first": "494000",
          "cells": {
            "152ba:Skyrim.esm": "494000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "wolf"
        ],
        "2": [
          "frost-troll",
          "wolf"
        ]
      },
      "bosses": {
        "2": {
          "word": "a frost troll",
          "base": "23abb:Skyrim.esm",
          "ambush": "f4c90:Skyrim.esm"
        }
      }
    },
    {
      "name": "Driftshade Refuge",
      "hold": "Winterhold",
      "location": "1916e:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "15288:Skyrim.esm",
        "3dd34:Skyrim.esm"
      ],
      "waysIn": {
        "15db3:Skyrim.esm": {
          "room": "15288:Skyrim.esm",
          "pos": [
            1029.1087646484375,
            -1902.3310546875,
            1033.0
          ],
          "rot": [
            0.0,
            0.0,
            1.9073486328125e-06
          ]
        }
      },
      "copies": {
        "2": {
          "first": "498000",
          "cells": {
            "15288:Skyrim.esm": "498000:Thornswood-Content.esp",
            "3dd34:Skyrim.esm": "498001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "silverhand",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a Silver Hand leader",
          "base": "a9548:Skyrim.esm"
        }
      }
    },
    {
      "name": "Frostflow Lighthouse",
      "hold": "Winterhold",
      "location": "19186:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "15274:Skyrim.esm",
        "471dc:Skyrim.esm"
      ],
      "waysIn": {
        "15de3:Skyrim.esm": {
          "room": "15274:Skyrim.esm",
          "pos": [
            107.9228515625,
            212.07760620117188,
            672.0
          ],
          "rot": [
            0.0,
            -0.0,
            2.356194496154785
          ]
        }
      },
      "waysOut": {
        "471ab:Skyrim.esm": {
          "room": "15274:Skyrim.esm",
          "why": "the trapdoor on the lighthouse's roof; inside, it leads out"
        }
      },
      "copies": {
        "2": {
          "first": "49c000",
          "cells": {
            "15274:Skyrim.esm": "49c000:Thornswood-Content.esp",
            "471dc:Skyrim.esm": "49c001:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "4a0000",
          "cells": {
            "15274:Skyrim.esm": "4a0000:Thornswood-Content.esp",
            "471dc:Skyrim.esm": "4a0001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "falmer",
          "chaurus",
          "skeever"
        ],
        "3": [
          "falmer",
          "chaurus",
          "bandit"
        ]
      },
      "bosses": {
        "2": {
          "word": "a Falmer chief",
          "base": "3e082:Skyrim.esm",
          "ambush": "d6c20:Skyrim.esm"
        },
        "3": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Saarthal",
      "hold": "Winterhold",
      "location": "19299:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "15220:Skyrim.esm",
        "1aec3:Skyrim.esm"
      ],
      "waysIn": {
        "15e82:Skyrim.esm": {
          "room": "15220:Skyrim.esm",
          "pos": [
            1660.3604736328125,
            -1591.325439453125,
            1154.89990234375
          ],
          "rot": [
            0.0,
            -0.0,
            1.7484555314695172e-07
          ]
        }
      },
      "copies": {
        "2": {
          "first": "4a4000",
          "cells": {
            "15220:Skyrim.esm": "4a4000:Thornswood-Content.esp",
            "1aec3:Skyrim.esm": "4a4001:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "4a8000",
          "cells": {
            "15220:Skyrim.esm": "4a8000:Thornswood-Content.esp",
            "1aec3:Skyrim.esm": "4a8001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "draugr",
          "skeleton"
        ],
        "3": [
          "draugr",
          "skeleton",
          "warlock"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        }
      },
      "notBoss": {
        "1bb27:Skyrim.esm": "Jyrik, whose own script fights Skyrim's College quest. The boss here stands by the end chest."
      },
      "opened": {
        "15e82:Skyrim.esm": "The only door, which Skyrim keeps locked with no key until its own College quest, so nobody could get in."
      }
    },
    {
      "name": "Sightless Pit",
      "hold": "Winterhold",
      "location": "192a8:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "35299:Skyrim.esm",
        "25195:Skyrim.esm",
        "81972:Skyrim.esm"
      ],
      "waysIn": {
        "819f9:Skyrim.esm": {
          "room": "35299:Skyrim.esm",
          "pos": [
            935.6128540039062,
            768.9735717773438,
            172.20675659179688
          ],
          "rot": [
            0.0,
            -0.0,
            0.0
          ]
        }
      },
      "waysOut": {
        "2731d:Skyrim.esm": {
          "room": "25195:Skyrim.esm",
          "why": "the temple door at the end; inside, it leads out"
        }
      },
      "copies": {
        "2": {
          "first": "4ac000",
          "cells": {
            "35299:Skyrim.esm": "4ac000:Thornswood-Content.esp",
            "25195:Skyrim.esm": "4ac001:Thornswood-Content.esp",
            "81972:Skyrim.esm": "4ac002:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "falmer",
          "spider",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a Falmer chief",
          "base": "3e082:Skyrim.esm",
          "ambush": "d6c20:Skyrim.esm"
        }
      }
    },
    {
      "name": "Stillborn Cave",
      "hold": "Winterhold",
      "location": "192b6:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "15206:Skyrim.esm"
      ],
      "waysIn": {
        "15eb8:Skyrim.esm": {
          "room": "15206:Skyrim.esm",
          "pos": [
            1509.9515380859375,
            -558.4080810546875,
            83.18920135498047
          ],
          "rot": [
            0.0,
            -0.0,
            -3.141592502593994
          ]
        }
      },
      "waysOut": {
        "2bb62:Skyrim.esm": {
          "room": "15206:Skyrim.esm",
          "why": "a back door Skyrim keeps switched off"
        }
      },
      "copies": {
        "2": {
          "first": "4b0000",
          "cells": {
            "15206:Skyrim.esm": "4b0000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "falmer",
          "chaurus",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a Falmer chief",
          "base": "3e082:Skyrim.esm",
          "ambush": "d6c20:Skyrim.esm"
        }
      }
    },
    {
      "name": "Alftand",
      "hold": "Winterhold",
      "location": "18ee1:Skyrim.esm",
      "tiers": [
        3,
        4
      ],
      "cells": [
        "152c3:Skyrim.esm",
        "56c1b:Skyrim.esm",
        "69857:Skyrim.esm",
        "69858:Skyrim.esm"
      ],
      "waysIn": {
        "15d48:Skyrim.esm": {
          "room": "152c3:Skyrim.esm",
          "pos": [
            -947.0382690429688,
            3958.835205078125,
            591.91748046875
          ],
          "rot": [
            0.0,
            -0.0,
            2.9698872566223145
          ]
        },
        "5bdc3:Skyrim.esm": {
          "room": "69858:Skyrim.esm",
          "pos": [
            4272.23779296875,
            8918.8134765625,
            -7637.2294921875
          ],
          "rot": [
            0.18918569386005402,
            -0.027506615966558456,
            -1.49745512008667
          ]
        },
        "5bdf1:Skyrim.esm": {
          "room": "69858:Skyrim.esm",
          "pos": [
            576.0,
            7856.0,
            -5664.0
          ],
          "rot": [
            0.0,
            0.0,
            -1.5707963705062866
          ]
        }
      },
      "waysOut": {
        "4e504:Skyrim.esm": {
          "room": "69857:Skyrim.esm",
          "why": "Blackreach's door, behind the last hall"
        },
        "641e8:Skyrim.esm": {
          "room": "69857:Skyrim.esm",
          "why": "the lift from the last hall; inside, it leads out"
        }
      },
      "copies": {
        "4": {
          "first": "4b4000",
          "cells": {
            "152c3:Skyrim.esm": "4b4000:Thornswood-Content.esp",
            "56c1b:Skyrim.esm": "4b4001:Thornswood-Content.esp",
            "69857:Skyrim.esm": "4b4002:Thornswood-Content.esp",
            "69858:Skyrim.esm": "4b4003:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "3": [
          "dwarven",
          "falmer"
        ],
        "4": [
          "dwarven",
          "falmer",
          "chaurus"
        ]
      },
      "bosses": {
        "3": {
          "word": "a Dwarven centurion",
          "base": "10fce6:Skyrim.esm",
          "ambush": "10fce7:Skyrim.esm"
        },
        "4": {
          "word": "a Falmer warlord",
          "base": "3e082:Skyrim.esm"
        }
      },
      "plainChests": {
        "901b2:Skyrim.esm": {
          "base": "2069a:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        }
      }
    },
    {
      "name": "Druadach Redoubt",
      "hold": "the Reach",
      "location": "1916f:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "4401b:Skyrim.esm"
      ],
      "waysIn": {
        "15db5:Skyrim.esm": {
          "room": "4401b:Skyrim.esm",
          "pos": [
            5433.21044921875,
            2760.750244140625,
            7913.69189453125
          ],
          "rot": [
            0.0,
            -0.0,
            -1.3483995199203491
          ]
        }
      },
      "copies": {
        "2": {
          "first": "4b8000",
          "cells": {
            "4401b:Skyrim.esm": "4b8000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "forsworn",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a Forsworn leader",
          "base": "442d2:Skyrim.esm",
          "ambush": "a4e5c:Skyrim.esm"
        }
      }
    },
    {
      "name": "Gloomreach",
      "hold": "the Reach",
      "location": "1918a:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "1526d:Skyrim.esm",
        "33779:Skyrim.esm"
      ],
      "waysIn": {
        "15ded:Skyrim.esm": {
          "room": "1526d:Skyrim.esm",
          "pos": [
            -1744.894287109375,
            516.8456420898438,
            215.5987091064453
          ],
          "rot": [
            0.0,
            -0.0,
            1.5707963705062866
          ]
        }
      },
      "copies": {
        "2": {
          "first": "4bc000",
          "cells": {
            "1526d:Skyrim.esm": "4bc000:Thornswood-Content.esp",
            "33779:Skyrim.esm": "4bc001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "falmer",
          "chaurus",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a Falmer chief",
          "base": "3e082:Skyrim.esm",
          "ambush": "d6c20:Skyrim.esm"
        }
      }
    },
    {
      "name": "Liar's Retreat",
      "hold": "the Reach",
      "location": "19264:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "aa20c:Skyrim.esm"
      ],
      "waysIn": {
        "15e1b:Skyrim.esm": {
          "room": "aa20c:Skyrim.esm",
          "pos": [
            1048.8297119140625,
            -3983.7412109375,
            164.41212463378906
          ],
          "rot": [
            0.0,
            -0.0,
            0.021599214524030685
          ]
        }
      },
      "copies": {
        "2": {
          "first": "4c0000",
          "cells": {
            "aa20c:Skyrim.esm": "4c0000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "falmer",
          "bandit",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a Falmer chief",
          "base": "3e082:Skyrim.esm",
          "ambush": "d6c20:Skyrim.esm"
        }
      }
    },
    {
      "name": "Nchuand-Zel",
      "hold": "the Reach",
      "location": "19283:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "15237:Skyrim.esm",
        "55215:Skyrim.esm",
        "571b4:Skyrim.esm",
        "58b4c:Skyrim.esm",
        "58b4d:Skyrim.esm"
      ],
      "waysIn": {
        "7f681:Skyrim.esm": {
          "room": "15237:Skyrim.esm",
          "pos": [
            2994.8623046875,
            -1081.7574462890625,
            656.0
          ],
          "rot": [
            0.0,
            0.0,
            0.0
          ]
        }
      },
      "endsAt": {
        "16df2:Skyrim.esm": "Markarth's Understone Keep, which the ruin's one door leads into."
      },
      "copies": {
        "2": {
          "first": "4c4000",
          "cells": {
            "15237:Skyrim.esm": "4c4000:Thornswood-Content.esp",
            "55215:Skyrim.esm": "4c4001:Thornswood-Content.esp",
            "571b4:Skyrim.esm": "4c4002:Thornswood-Content.esp",
            "58b4c:Skyrim.esm": "4c4003:Thornswood-Content.esp",
            "58b4d:Skyrim.esm": "4c4004:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "4c8000",
          "cells": {
            "15237:Skyrim.esm": "4c8000:Thornswood-Content.esp",
            "55215:Skyrim.esm": "4c8001:Thornswood-Content.esp",
            "571b4:Skyrim.esm": "4c8002:Thornswood-Content.esp",
            "58b4c:Skyrim.esm": "4c8003:Thornswood-Content.esp",
            "58b4d:Skyrim.esm": "4c8004:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "spider"
        ],
        "2": [
          "dwarven",
          "spider"
        ],
        "3": [
          "dwarven",
          "falmer",
          "spider"
        ]
      },
      "bosses": {
        "2": {
          "word": "a Dwarven centurion",
          "base": "10fce6:Skyrim.esm",
          "ambush": "10fce7:Skyrim.esm"
        },
        "3": {
          "word": "a Falmer warlord",
          "base": "3e082:Skyrim.esm"
        }
      },
      "plainChests": {
        "7f62f:Skyrim.esm": {
          "base": "2069a:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        }
      }
    },
    {
      "name": "Reachcliff Cave",
      "hold": "the Reach",
      "location": "19292:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "15227:Skyrim.esm"
      ],
      "waysIn": {
        "15ee0:Skyrim.esm": {
          "room": "15227:Skyrim.esm",
          "pos": [
            -1663.999755859375,
            9280.0,
            1539.091552734375
          ],
          "rot": [
            0.0,
            -0.0,
            -3.141592502593994
          ]
        }
      },
      "waysOut": {
        "dae8e:Skyrim.esm": {
          "room": "15227:Skyrim.esm",
          "why": "a back door Skyrim keeps switched off"
        }
      },
      "copies": {
        "2": {
          "first": "4cc000",
          "cells": {
            "15227:Skyrim.esm": "4cc000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "draugr",
          "skeleton"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        }
      },
      "bossRef": "1c503:Skyrim.esm",
      "bossUp": "Skyrim switches the crypt's draugr lord on only for its own quest; here it stands as the boss.",
      "bossChest": {
        "ref": "c89c6:Skyrim.esm",
        "base": "20671:Skyrim.esm",
        "why": "The chest at the end, which Skyrim does not mark as one."
      }
    },
    {
      "name": "Darkfall Cave",
      "hold": "the Reach",
      "location": "a87a:Dawnguard.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "4346:Dawnguard.esm"
      ],
      "waysIn": {
        "4c0e:Dawnguard.esm": {
          "room": "4346:Dawnguard.esm",
          "pos": [
            949.7733154296875,
            2182.989501953125,
            237.48226928710938
          ],
          "rot": [
            0.0,
            -0.0,
            -3.0880064964294434
          ]
        }
      },
      "waysOut": {
        "4c11:Dawnguard.esm": {
          "room": "4346:Dawnguard.esm",
          "why": "the door of the passage behind it, which Skyrim's own quest opens"
        },
        "15044:Dawnguard.esm": {
          "room": "4346:Dawnguard.esm",
          "why": "a door Skyrim keeps switched off"
        }
      },
      "copies": {
        "2": {
          "first": "4d0000",
          "cells": {
            "4346:Dawnguard.esm": "4d0000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "spider"
        ],
        "2": [
          "troll",
          "spider"
        ]
      },
      "bosses": {
        "2": {
          "word": "a giant frostbite spider",
          "base": "23aab:Skyrim.esm"
        }
      }
    },
    {
      "name": "Soljund's Sinkhole",
      "hold": "the Reach",
      "location": "3059a:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "151f3:Skyrim.esm"
      ],
      "waysIn": {
        "15eae:Skyrim.esm": {
          "room": "151f3:Skyrim.esm",
          "pos": [
            13.635843276977539,
            -1494.6807861328125,
            890.8536987304688
          ],
          "rot": [
            0.0,
            -0.0,
            1.7484555314695172e-07
          ]
        }
      },
      "copies": {
        "2": {
          "first": "4d4000",
          "cells": {
            "151f3:Skyrim.esm": "4d4000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "draugr",
          "skeleton"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        }
      }
    },
    {
      "name": "Valthume",
      "hold": "the Reach",
      "location": "33da0:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "8cdee:Skyrim.esm",
        "336fb:Skyrim.esm",
        "33d68:Skyrim.esm"
      ],
      "waysIn": {
        "8d5ca:Skyrim.esm": {
          "room": "8cdee:Skyrim.esm",
          "pos": [
            -1912.7781982421875,
            85.735107421875,
            -2332.70751953125
          ],
          "rot": [
            0.0,
            0.0,
            -0.9999542236328125
          ]
        }
      },
      "copies": {
        "2": {
          "first": "4d8000",
          "cells": {
            "8cdee:Skyrim.esm": "4d8000:Thornswood-Content.esp",
            "336fb:Skyrim.esm": "4d8001:Thornswood-Content.esp",
            "33d68:Skyrim.esm": "4d8002:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "4dc000",
          "cells": {
            "8cdee:Skyrim.esm": "4dc000:Thornswood-Content.esp",
            "336fb:Skyrim.esm": "4dc001:Thornswood-Content.esp",
            "33d68:Skyrim.esm": "4dc002:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "draugr",
          "spider",
          "skeleton"
        ],
        "3": [
          "draugr",
          "warlock",
          "skeleton"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a dragon priest",
          "base": "2025c:Skyrim.esm"
        }
      },
      "notBoss": {
        "4cf61:Skyrim.esm": "Hevnoraak, whom only Skyrim's own quest wakes, in another hall than the end chest."
      }
    },
    {
      "name": "Rebel's Cairn",
      "hold": "the Reach",
      "location": "a828b:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "a9194:Skyrim.esm"
      ],
      "waysIn": {
        "a91a7:Skyrim.esm": {
          "room": "a9194:Skyrim.esm",
          "pos": [
            5238.6806640625,
            -4986.78955078125,
            937.5237426757812
          ],
          "rot": [
            0.0,
            -0.0,
            -2.5831844806671143
          ]
        }
      },
      "copies": {
        "2": {
          "first": "4e0000",
          "cells": {
            "a9194:Skyrim.esm": "4e0000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "draugr",
          "skeleton"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        }
      }
    },
    {
      "name": "Ragnvald",
      "hold": "the Reach",
      "location": "1928f:Skyrim.esm",
      "tiers": [
        3,
        4
      ],
      "cells": [
        "1522a:Skyrim.esm",
        "1b7c0:Skyrim.esm",
        "1d09a:Skyrim.esm"
      ],
      "waysIn": {
        "15e6f:Skyrim.esm": {
          "room": "1522a:Skyrim.esm",
          "pos": [
            763.9998168945312,
            -3137.0,
            957.0
          ],
          "rot": [
            0.0,
            0.0,
            0.0
          ]
        }
      },
      "copies": {
        "4": {
          "first": "4e4000",
          "cells": {
            "1522a:Skyrim.esm": "4e4000:Thornswood-Content.esp",
            "1b7c0:Skyrim.esm": "4e4001:Thornswood-Content.esp",
            "1d09a:Skyrim.esm": "4e4002:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "3": [
          "draugr",
          "skeleton",
          "forsworn"
        ],
        "4": [
          "draugr",
          "skeleton"
        ]
      },
      "bosses": {
        "3": {
          "word": "a Forsworn leader",
          "base": "442d2:Skyrim.esm",
          "ambush": "a4e5c:Skyrim.esm"
        },
        "4": {
          "word": "a dragon priest",
          "base": "2025c:Skyrim.esm"
        }
      },
      "notBoss": {
        "8767a:Skyrim.esm": "Otar lies in a shut coffin that only Skyrim's own quest opens. The boss here stands by the end chest."
      },
      "plainChests": {
        "3722a:Skyrim.esm": {
          "base": "20670:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        }
      }
    },
    {
      "name": "Bthardamz",
      "hold": "the Reach",
      "location": "19152:Skyrim.esm",
      "tiers": [
        3,
        4
      ],
      "cells": [
        "361fa:Skyrim.esm",
        "30442:Skyrim.esm",
        "361f9:Skyrim.esm",
        "5912d:Skyrim.esm",
        "5a856:Skyrim.esm",
        "5a857:Skyrim.esm"
      ],
      "waysIn": {
        "15d77:Skyrim.esm": {
          "room": "361fa:Skyrim.esm",
          "pos": [
            7847.44775390625,
            -1567.93701171875,
            5617.67822265625
          ],
          "rot": [
            0.0,
            -0.0,
            -1.5291969776153564
          ]
        }
      },
      "waysOut": {
        "3e1db:Skyrim.esm": {
          "room": "30442:Skyrim.esm",
          "why": "the lift from the last hall; inside, it leads out"
        }
      },
      "copies": {
        "4": {
          "first": "4e8000",
          "cells": {
            "361fa:Skyrim.esm": "4e8000:Thornswood-Content.esp",
            "30442:Skyrim.esm": "4e8001:Thornswood-Content.esp",
            "361f9:Skyrim.esm": "4e8002:Thornswood-Content.esp",
            "5912d:Skyrim.esm": "4e8003:Thornswood-Content.esp",
            "5a856:Skyrim.esm": "4e8004:Thornswood-Content.esp",
            "5a857:Skyrim.esm": "4e8005:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "3": [
          "dwarven",
          "spider"
        ],
        "4": [
          "dwarven",
          "falmer",
          "chaurus"
        ]
      },
      "bosses": {
        "3": {
          "word": "a Dwarven centurion",
          "base": "10fce6:Skyrim.esm",
          "ambush": "10fce7:Skyrim.esm"
        },
        "4": {
          "word": "a Falmer warlord",
          "base": "3e082:Skyrim.esm"
        }
      },
      "bossChest": {
        "ref": "10f795:Skyrim.esm",
        "base": "20652:Skyrim.esm",
        "why": "The chest at the end, which Skyrim does not mark as one."
      }
    },
    {
      "name": "Deepwood Redoubt and Hag's End",
      "hold": "the Reach",
      "location": "19162:Skyrim.esm",
      "tiers": [
        3,
        4
      ],
      "cells": [
        "1529c:Skyrim.esm",
        "29ab7:Skyrim.esm",
        "59398:Skyrim.esm"
      ],
      "waysIn": {
        "15d9b:Skyrim.esm": {
          "room": "1529c:Skyrim.esm",
          "pos": [
            -3235.900634765625,
            2432.228759765625,
            -720.8584594726562
          ],
          "rot": [
            0.0,
            0.0,
            1.5775004625320435
          ]
        }
      },
      "copies": {
        "4": {
          "first": "4ec000",
          "cells": {
            "1529c:Skyrim.esm": "4ec000:Thornswood-Content.esp",
            "29ab7:Skyrim.esm": "4ec001:Thornswood-Content.esp",
            "59398:Skyrim.esm": "4ec002:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "3": [
          "forsworn",
          "spider"
        ],
        "4": [
          "forsworn",
          "witch",
          "spider"
        ]
      },
      "bosses": {
        "3": {
          "word": "a Forsworn leader",
          "base": "442d2:Skyrim.esm",
          "ambush": "a4e5c:Skyrim.esm"
        },
        "4": {
          "word": "a hagraven",
          "base": "23ab0:Skyrim.esm"
        }
      },
      "notBoss": {
        "984c4:Skyrim.esm": "The redoubt's own leader, on the way. The end chest is in Hag's End."
      },
      "bossChest": {
        "ref": "9d31c:Skyrim.esm",
        "base": "20671:Skyrim.esm",
        "why": "The chest at the end, which Skyrim does not mark as one."
      },
      "plainChests": {
        "9831d:Skyrim.esm": {
          "base": "20670:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        },
        "982d3:Skyrim.esm": {
          "base": "20665:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        },
        "984f2:Skyrim.esm": {
          "base": "20654:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        }
      }
    },
    {
      "name": "Angarvunde",
      "hold": "the Rift",
      "location": "18ee3:Skyrim.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "152c1:Skyrim.esm",
        "2d524:Skyrim.esm",
        "2d525:Skyrim.esm"
      ],
      "waysIn": {
        "15d50:Skyrim.esm": {
          "room": "152c1:Skyrim.esm",
          "pos": [
            1869.1827392578125,
            626.3187255859375,
            746.7689208984375
          ],
          "rot": [
            0.0,
            -0.0,
            3.1415927410125732
          ]
        }
      },
      "copies": {
        "2": {
          "first": "4f0000",
          "cells": {
            "152c1:Skyrim.esm": "4f0000:Thornswood-Content.esp",
            "2d524:Skyrim.esm": "4f0001:Thornswood-Content.esp",
            "2d525:Skyrim.esm": "4f0002:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "4f4000",
          "cells": {
            "152c1:Skyrim.esm": "4f4000:Thornswood-Content.esp",
            "2d524:Skyrim.esm": "4f4001:Thornswood-Content.esp",
            "2d525:Skyrim.esm": "4f4002:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "draugr",
          "skeleton"
        ],
        "3": [
          "draugr",
          "skeleton",
          "bandit"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      },
      "bossChest": {
        "ref": "10949f:Skyrim.esm",
        "base": "20671:Skyrim.esm",
        "why": "The chest at the end, which Skyrim does not mark as one."
      },
      "stairs": [
        {
          "room": "152c1:Skyrim.esm",
          "from": [
            4369,
            -10145,
            -1248
          ],
          "to": [
            4329,
            -10149,
            -2032
          ],
          "why": "The shaft past the last gate, whose floor sinks into stairs."
        }
      ]
    },
    {
      "name": "Broken Helm Hollow",
      "hold": "the Rift",
      "location": "1914e:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "152b0:Skyrim.esm"
      ],
      "waysIn": {
        "15d6f:Skyrim.esm": {
          "room": "152b0:Skyrim.esm",
          "pos": [
            1331.6070556640625,
            -1175.10595703125,
            553.4555053710938
          ],
          "rot": [
            0.0,
            -0.0,
            5.960465188081798e-08
          ]
        }
      },
      "copies": {
        "2": {
          "first": "4f8000",
          "cells": {
            "152b0:Skyrim.esm": "4f8000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "bandit",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Redwater Den",
      "hold": "the Rift",
      "location": "4d6f:Dawnguard.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "5eab:Dawnguard.esm",
        "5eaa:Dawnguard.esm"
      ],
      "waysIn": {
        "5eb4:Dawnguard.esm": {
          "room": "5eab:Dawnguard.esm",
          "pos": [
            2437.484375,
            2774.9140625,
            7040.2578125
          ],
          "rot": [
            0.0,
            0.0,
            -1.5707963705062866
          ]
        }
      },
      "copies": {
        "2": {
          "first": "4fc000",
          "cells": {
            "5eab:Dawnguard.esm": "4fc000:Thornswood-Content.esp",
            "5eaa:Dawnguard.esm": "4fc001:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "500000",
          "cells": {
            "5eab:Dawnguard.esm": "500000:Thornswood-Content.esp",
            "5eaa:Dawnguard.esm": "500001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "vampire",
          "skeleton"
        ],
        "3": [
          "vampire",
          "warlock",
          "skeleton"
        ]
      },
      "bosses": {
        "2": {
          "word": "a master vampire",
          "base": "2f9e2:Skyrim.esm"
        },
        "3": {
          "word": "a necromancer",
          "base": "e1050:Skyrim.esm"
        }
      }
    },
    {
      "name": "Ruunvald Excavation",
      "hold": "the Rift",
      "location": "7b21:Dawnguard.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "3bf0:Dawnguard.esm",
        "7066:Dawnguard.esm"
      ],
      "waysIn": {
        "7b24:Dawnguard.esm": {
          "room": "3bf0:Dawnguard.esm",
          "pos": [
            79.37877655029297,
            -1815.8033447265625,
            880.3660888671875
          ],
          "rot": [
            0.0,
            -0.0,
            0.1845187395811081
          ]
        }
      },
      "waysOut": {
        "13821:Dawnguard.esm": {
          "room": "7066:Dawnguard.esm",
          "why": "the temple door behind the last hall, locked from outside; inside, it leads out"
        }
      },
      "copies": {
        "2": {
          "first": "504000",
          "cells": {
            "3bf0:Dawnguard.esm": "504000:Thornswood-Content.esp",
            "7066:Dawnguard.esm": "504001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "warlock",
          "skeleton"
        ]
      },
      "bosses": {
        "2": {
          "word": "a warlock",
          "base": "e0ffe:Skyrim.esm",
          "ambush": "e221b:Skyrim.esm"
        }
      },
      "bossRef": "13d16:Dawnguard.esm",
      "bossChest": {
        "ref": "13753:Dawnguard.esm",
        "base": "2065d:Skyrim.esm",
        "why": "The chest at the end, which Skyrim does not mark as one."
      },
      "opened": {
        "7b24:Dawnguard.esm": "The dig's front door, which Skyrim keeps switched off until its own quest."
      }
    },
    {
      "name": "Darklight Tower",
      "hold": "the Rift",
      "location": "1915d:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "1529f:Skyrim.esm",
        "3cbcb:Skyrim.esm"
      ],
      "waysIn": {
        "15d91:Skyrim.esm": {
          "room": "1529f:Skyrim.esm",
          "pos": [
            2048.0,
            128.0,
            -1024.0
          ],
          "rot": [
            0.0,
            -0.0,
            -1.5707963705062866
          ]
        }
      },
      "waysOut": {
        "339d1:Skyrim.esm": {
          "room": "3cbcb:Skyrim.esm",
          "why": "the door on the tower's top; inside, it leads out"
        }
      },
      "copies": {
        "2": {
          "first": "508000",
          "cells": {
            "1529f:Skyrim.esm": "508000:Thornswood-Content.esp",
            "3cbcb:Skyrim.esm": "508001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "witch",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a hagraven",
          "base": "23ab0:Skyrim.esm"
        }
      },
      "bossRef": "304f1:Skyrim.esm",
      "bossChest": {
        "ref": "ea74e:Skyrim.esm",
        "base": "20667:Skyrim.esm",
        "why": "The chest at the end, which Skyrim does not mark as one."
      }
    },
    {
      "name": "Faldar's Tooth",
      "hold": "the Rift",
      "location": "19175:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "15286:Skyrim.esm"
      ],
      "waysIn": {
        "15dc1:Skyrim.esm": {
          "room": "15286:Skyrim.esm",
          "pos": [
            867.9493408203125,
            791.8154296875,
            -256.0
          ],
          "rot": [
            0.0,
            -0.0,
            -0.7853981852531433
          ]
        }
      },
      "waysOut": {
        "42578:Skyrim.esm": {
          "room": "15286:Skyrim.esm",
          "why": "the upper door; inside, it leads out"
        }
      },
      "copies": {
        "2": {
          "first": "50c000",
          "cells": {
            "15286:Skyrim.esm": "50c000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "timber-wolf"
        ],
        "2": [
          "bandit",
          "timber-wolf"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      },
      "bossRef": "43a75:Skyrim.esm",
      "bossChest": {
        "ref": "913e0:Skyrim.esm",
        "base": "2064f:Skyrim.esm",
        "why": "The chest at the end, which Skyrim does not mark as one."
      }
    },
    {
      "name": "Shroud Hearth Barrow",
      "hold": "the Rift",
      "location": "6ccc6:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "6ccbb:Skyrim.esm",
        "d9dc7:Skyrim.esm"
      ],
      "waysIn": {
        "6ccbc:Skyrim.esm": {
          "room": "6ccbb:Skyrim.esm",
          "pos": [
            1280.0,
            9472.0,
            -735.5260620117188
          ],
          "rot": [
            0.0,
            -0.0,
            -1.5707963705062866
          ]
        }
      },
      "copies": {
        "2": {
          "first": "510000",
          "cells": {
            "6ccbb:Skyrim.esm": "510000:Thornswood-Content.esp",
            "d9dc7:Skyrim.esm": "510001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "draugr",
          "skeleton"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        }
      },
      "plainChests": {
        "6fa34:Skyrim.esm": {
          "base": "20670:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        }
      }
    },
    {
      "name": "Tolvald's Cave",
      "hold": "the Rift",
      "location": "192bc:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "15201:Skyrim.esm",
        "275d8:Skyrim.esm",
        "275d9:Skyrim.esm"
      ],
      "waysIn": {
        "15ec2:Skyrim.esm": {
          "room": "15201:Skyrim.esm",
          "pos": [
            -2550.537109375,
            4124.8037109375,
            380.85040283203125
          ],
          "rot": [
            0.0,
            -0.0,
            -3.141591787338257
          ]
        }
      },
      "copies": {
        "2": {
          "first": "514000",
          "cells": {
            "15201:Skyrim.esm": "514000:Thornswood-Content.esp",
            "275d8:Skyrim.esm": "514001:Thornswood-Content.esp",
            "275d9:Skyrim.esm": "514002:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "falmer",
          "chaurus",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a Falmer chief",
          "base": "3e082:Skyrim.esm",
          "ambush": "d6c20:Skyrim.esm"
        }
      },
      "plainChests": {
        "3c4db:Skyrim.esm": {
          "base": "3ac21:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        },
        "f560f:Skyrim.esm": {
          "base": "20659:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        }
      }
    },
    {
      "name": "Treva's Watch",
      "hold": "the Rift",
      "location": "192bd:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "15200:Skyrim.esm",
        "4761b:Skyrim.esm"
      ],
      "waysIn": {
        "476fb:Skyrim.esm": {
          "room": "15200:Skyrim.esm",
          "pos": [
            2208.0,
            -1664.0,
            896.0
          ],
          "rot": [
            0.0,
            -0.0,
            -1.5707963705062866
          ]
        }
      },
      "waysOut": {
        "47784:Skyrim.esm": {
          "room": "15200:Skyrim.esm",
          "why": "the door beside the last chest; inside, it leads out"
        },
        "47998:Skyrim.esm": {
          "room": "4761b:Skyrim.esm",
          "why": "the fort's own gate house, which opens from inside"
        }
      },
      "copies": {
        "2": {
          "first": "518000",
          "cells": {
            "15200:Skyrim.esm": "518000:Thornswood-Content.esp",
            "4761b:Skyrim.esm": "518001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "bandit",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Fallowstone Cave",
      "hold": "the Rift",
      "location": "19176:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "243de:Skyrim.esm",
        "204c7:Skyrim.esm"
      ],
      "waysIn": {
        "15dc3:Skyrim.esm": {
          "room": "243de:Skyrim.esm",
          "pos": [
            2510.416259765625,
            4878.4326171875,
            2638.47412109375
          ],
          "rot": [
            0.0,
            0.0,
            -0.670795202255249
          ]
        }
      },
      "copies": {
        "2": {
          "first": "51c000",
          "cells": {
            "243de:Skyrim.esm": "51c000:Thornswood-Content.esp",
            "204c7:Skyrim.esm": "51c001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "timber-wolf"
        ],
        "2": [
          "brown-bear",
          "cave-bear",
          "timber-wolf"
        ]
      },
      "bosses": {
        "2": {
          "word": "an alpha wolf",
          "base": "ThornswoodAlphaWolf"
        }
      },
      "notBoss": {
        "96e80:Skyrim.esm": "A wolf in the first cave, far from the end chest.",
        "96e7f:Skyrim.esm": "A wolf in the first cave, far from the end chest."
      },
      "bossChest": {
        "ref": "c7407:Skyrim.esm",
        "base": "774bf:Skyrim.esm",
        "why": "The chest at the end, which Skyrim does not mark as one."
      },
      "plainChests": {
        "96cfd:Skyrim.esm": {
          "base": "3ac21:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        }
      }
    },
    {
      "name": "Darkwater Pass",
      "hold": "the Rift",
      "location": "1915f:Skyrim.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "2c965:Skyrim.esm"
      ],
      "waysIn": {
        "15d95:Skyrim.esm": {
          "room": "2c965:Skyrim.esm",
          "pos": [
            100608.2890625,
            -46112.703125,
            -2271.018798828125
          ],
          "rot": [
            0.0,
            -0.0,
            -3.1415913105010986
          ]
        }
      },
      "waysOut": {
        "2cf23:Skyrim.esm": {
          "room": "2c965:Skyrim.esm",
          "why": "the far end of the pass; inside, it leads out"
        }
      },
      "copies": {
        "2": {
          "first": "520000",
          "cells": {
            "2c965:Skyrim.esm": "520000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "falmer",
          "chaurus",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a Falmer chief",
          "base": "3e082:Skyrim.esm",
          "ambush": "d6c20:Skyrim.esm"
        }
      }
    },
    {
      "name": "Forelhost",
      "hold": "the Rift",
      "location": "1917a:Skyrim.esm",
      "tiers": [
        3,
        4
      ],
      "cells": [
        "1527f:Skyrim.esm",
        "22f52:Skyrim.esm",
        "22f53:Skyrim.esm"
      ],
      "waysIn": {
        "15dcb:Skyrim.esm": {
          "room": "1527f:Skyrim.esm",
          "pos": [
            513.3512573242188,
            -1337.0052490234375,
            0.0
          ],
          "rot": [
            0.0,
            -0.0,
            2.1159651169000426e-06
          ]
        }
      },
      "waysOut": {
        "2417b:Skyrim.esm": {
          "room": "22f52:Skyrim.esm",
          "why": "the door on the mountain top, behind the last hall; inside, it leads out"
        }
      },
      "copies": {
        "4": {
          "first": "524000",
          "cells": {
            "1527f:Skyrim.esm": "524000:Thornswood-Content.esp",
            "22f52:Skyrim.esm": "524001:Thornswood-Content.esp",
            "22f53:Skyrim.esm": "524002:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "3": [
          "draugr",
          "skeleton",
          "ghost"
        ],
        "4": [
          "draugr",
          "skeleton",
          "ghost"
        ]
      },
      "bosses": {
        "3": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "4": {
          "word": "a dragon priest",
          "base": "2025c:Skyrim.esm"
        }
      },
      "notBoss": {
        "10f8da:Skyrim.esm": "Skyrim switches this one on only for its own quest; the other stands here already."
      },
      "opened": {
        "15dcb:Skyrim.esm": "The stronghold's front door, whose key only Skyrim's own quest gives, so nobody could get in."
      }
    },
    {
      "name": "Avanchnzel",
      "hold": "the Rift",
      "location": "18ee5:Skyrim.esm",
      "tiers": [
        3,
        4
      ],
      "cells": [
        "152be:Skyrim.esm",
        "37b76:Skyrim.esm",
        "4c6dd:Skyrim.esm"
      ],
      "waysIn": {
        "15d5a:Skyrim.esm": {
          "room": "152be:Skyrim.esm",
          "pos": [
            -3730.056884765625,
            7772.3115234375,
            -43.65732955932617
          ],
          "rot": [
            0.0,
            0.0,
            3.0061957836151123
          ]
        }
      },
      "waysOut": {
        "6d569:Skyrim.esm": {
          "room": "152be:Skyrim.esm",
          "why": "the quick way out, barred from inside; it leads out"
        }
      },
      "copies": {
        "4": {
          "first": "528000",
          "cells": {
            "152be:Skyrim.esm": "528000:Thornswood-Content.esp",
            "37b76:Skyrim.esm": "528001:Thornswood-Content.esp",
            "4c6dd:Skyrim.esm": "528002:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "3": [
          "dwarven",
          "bandit"
        ],
        "4": [
          "dwarven",
          "spider"
        ]
      },
      "bosses": {
        "3": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        },
        "4": {
          "word": "a Dwarven centurion",
          "base": "10fce6:Skyrim.esm",
          "ambush": "10fce7:Skyrim.esm"
        }
      },
      "bossRef": "44636:Skyrim.esm",
      "bossChest": {
        "ref": "c8996:Skyrim.esm",
        "base": "20652:Skyrim.esm",
        "why": "The chest at the end, which Skyrim does not mark as one."
      },
      "opened": {
        "15d5a:Skyrim.esm": "The front door, which Skyrim keeps switched off until its own quest. The other door is barred from inside."
      }
    },
    {
      "name": "Bristleback Cave",
      "hold": "Solstheim",
      "location": "32892:Dragonborn.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "1bbfb:Dragonborn.esm"
      ],
      "waysIn": {
        "1bc49:Dragonborn.esm": {
          "room": "1bbfb:Dragonborn.esm",
          "pos": [
            1681.8424072265625,
            -2719.330322265625,
            4247.8544921875
          ],
          "rot": [
            0.0,
            0.0,
            0.0
          ]
        }
      },
      "copies": {
        "2": {
          "first": "52c000",
          "cells": {
            "1bbfb:Dragonborn.esm": "52c000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "riekling",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a mounted riekling chief",
          "base": "25e19:Dragonborn.esm"
        }
      }
    },
    {
      "name": "Castle Karstaag Ruins",
      "hold": "Solstheim",
      "location": "1429e:Dragonborn.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "142fb:Dragonborn.esm"
      ],
      "waysIn": {
        "18ede:Dragonborn.esm": {
          "room": "142fb:Dragonborn.esm",
          "pos": [
            -1820.529052734375,
            274.3520812988281,
            502.8818359375
          ],
          "rot": [
            0.0,
            0.0,
            0.0
          ]
        }
      },
      "waysOut": {
        "18edd:Dragonborn.esm": {
          "room": "142fb:Dragonborn.esm",
          "why": "the lower door; inside, it leads out"
        }
      },
      "copies": {
        "2": {
          "first": "530000",
          "cells": {
            "142fb:Dragonborn.esm": "530000:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "534000",
          "cells": {
            "142fb:Dragonborn.esm": "534000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "wolf"
        ],
        "2": [
          "riekling",
          "wolf"
        ],
        "3": [
          "riekling",
          "frost-troll",
          "wolf"
        ]
      },
      "bosses": {
        "2": {
          "word": "a mounted riekling chief",
          "base": "25e19:Dragonborn.esm"
        },
        "3": {
          "word": "a frost troll",
          "base": "23abb:Skyrim.esm",
          "ambush": "f4c90:Skyrim.esm"
        }
      },
      "plainChests": {
        "19996:Dragonborn.esm": {
          "base": "25e48:Dragonborn.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        }
      }
    },
    {
      "name": "Damphall Mine",
      "hold": "Solstheim",
      "location": "296da:Dragonborn.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "1c080:Dragonborn.esm"
      ],
      "waysIn": {
        "29a23:Dragonborn.esm": {
          "room": "1c080:Dragonborn.esm",
          "pos": [
            -3834.848388671875,
            6623.6875,
            372.7956848144531
          ],
          "rot": [
            0.0,
            -0.0,
            2.3831934928894043
          ]
        }
      },
      "copies": {
        "2": {
          "first": "538000",
          "cells": {
            "1c080:Dragonborn.esm": "538000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeever"
        ],
        "2": [
          "bandit",
          "skeever"
        ]
      },
      "bosses": {
        "2": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        }
      }
    },
    {
      "name": "Highpoint Tower",
      "hold": "Solstheim",
      "location": "184fc:Dragonborn.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "184f0:Dragonborn.esm"
      ],
      "waysIn": {
        "184ff:Dragonborn.esm": {
          "room": "184f0:Dragonborn.esm",
          "pos": [
            4352.08984375,
            3702.16162109375,
            1519.35888671875
          ],
          "rot": [
            0.0,
            0.0,
            0.0
          ]
        }
      },
      "copies": {
        "2": {
          "first": "53c000",
          "cells": {
            "184f0:Dragonborn.esm": "53c000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "spider"
        ],
        "2": [
          "ash-spawn",
          "spider"
        ]
      },
      "bosses": {
        "2": {
          "word": "a warlock",
          "base": "e0ffe:Skyrim.esm",
          "ambush": "e221b:Skyrim.esm"
        }
      },
      "notBoss": {
        "19b87:Dragonborn.esm": "Ildari, whose own script gets them up again for Skyrim's quest. The boss here stands by the end chest."
      }
    },
    {
      "name": "Frossel",
      "hold": "Solstheim",
      "location": "142a6:Dragonborn.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "142f7:Dragonborn.esm"
      ],
      "waysIn": {
        "182f1:Dragonborn.esm": {
          "room": "142f7:Dragonborn.esm",
          "pos": [
            -1306.4541015625,
            191.11436462402344,
            559.18212890625
          ],
          "rot": [
            0.0,
            -0.0,
            1.6000006198883057
          ]
        }
      },
      "copies": {
        "2": {
          "first": "540000",
          "cells": {
            "142f7:Dragonborn.esm": "540000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "wolf"
        ],
        "2": [
          "riekling",
          "wolf"
        ]
      },
      "bosses": {
        "2": {
          "word": "a mounted riekling chief",
          "base": "25e19:Dragonborn.esm"
        }
      }
    },
    {
      "name": "Temple of Miraak",
      "hold": "Solstheim",
      "location": "142b6:Dragonborn.esm",
      "tiers": [
        1,
        2,
        3
      ],
      "cells": [
        "142f0:Dragonborn.esm",
        "19cd7:Dragonborn.esm"
      ],
      "waysIn": {
        "18275:Dragonborn.esm": {
          "room": "142f0:Dragonborn.esm",
          "pos": [
            8191.41455078125,
            -6026.83837890625,
            501.8074951171875
          ],
          "rot": [
            0.0,
            -0.0,
            -0.039999913424253464
          ]
        }
      },
      "waysOut": {
        "1a204:Dragonborn.esm": {
          "room": "19cd7:Dragonborn.esm",
          "why": "the door behind the last hall; inside, it leads out"
        }
      },
      "copies": {
        "2": {
          "first": "544000",
          "cells": {
            "142f0:Dragonborn.esm": "544000:Thornswood-Content.esp",
            "19cd7:Dragonborn.esm": "544001:Thornswood-Content.esp"
          }
        },
        "3": {
          "first": "548000",
          "cells": {
            "142f0:Dragonborn.esm": "548000:Thornswood-Content.esp",
            "19cd7:Dragonborn.esm": "548001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "draugr",
          "skeleton"
        ],
        "3": [
          "draugr",
          "cultist",
          "skeleton"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        },
        "3": {
          "word": "a cultist leader",
          "base": "3564c:Dragonborn.esm"
        }
      },
      "plainChests": {
        "18a2e:Dragonborn.esm": {
          "base": "20670:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        }
      }
    },
    {
      "name": "Vahlok's Tomb",
      "hold": "Solstheim",
      "location": "142ba:Dragonborn.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "142ef:Dragonborn.esm"
      ],
      "waysIn": {
        "173b0:Dragonborn.esm": {
          "room": "142ef:Dragonborn.esm",
          "pos": [
            6208.0576171875,
            2748.567626953125,
            1309.961669921875
          ],
          "rot": [
            0.0,
            0.0,
            1.5707963705062866
          ]
        }
      },
      "copies": {
        "2": {
          "first": "54c000",
          "cells": {
            "142ef:Dragonborn.esm": "54c000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "skeleton"
        ],
        "2": [
          "draugr",
          "skeleton"
        ]
      },
      "bosses": {
        "2": {
          "word": "a draugr lord",
          "base": "b7988:Skyrim.esm",
          "ambush": "b7989:Skyrim.esm",
          "species": "draugr"
        }
      },
      "bossRef": "1cad0:Dragonborn.esm",
      "plainChests": {
        "317f1:Dragonborn.esm": {
          "base": "20670:Skyrim.esm",
          "why": "A side chest. The end chest is the one its boss stands by."
        }
      }
    },
    {
      "name": "Ashfallow Citadel",
      "hold": "Solstheim",
      "location": "142c5:Dragonborn.esm",
      "tiers": [
        1,
        2
      ],
      "cells": [
        "1be37:Dragonborn.esm"
      ],
      "waysIn": {
        "1bf36:Dragonborn.esm": {
          "room": "1be37:Dragonborn.esm",
          "pos": [
            530.920166015625,
            -23.02629280090332,
            107.010009765625
          ],
          "rot": [
            0.0,
            0.0,
            -0.7853981852531433
          ]
        }
      },
      "copies": {
        "2": {
          "first": "550000",
          "cells": {
            "1be37:Dragonborn.esm": "550000:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "1": [
          "spider"
        ],
        "2": [
          "morag-tong",
          "spider"
        ]
      },
      "bosses": {
        "2": {
          "word": "a Morag Tong leader",
          "base": "271c4:Dragonborn.esm"
        }
      }
    },
    {
      "name": "Fahlbtharz",
      "hold": "Solstheim",
      "location": "142a0:Dragonborn.esm",
      "tiers": [
        3,
        4
      ],
      "cells": [
        "142fa:Dragonborn.esm",
        "1d502:Dragonborn.esm",
        "1dd03:Dragonborn.esm",
        "1dd04:Dragonborn.esm"
      ],
      "waysIn": {
        "1aead:Dragonborn.esm": {
          "room": "142fa:Dragonborn.esm",
          "pos": [
            3598.779541015625,
            -1431.9404296875,
            -4.449131011962891
          ],
          "rot": [
            -0.3951329290866852,
            0.004612721037119627,
            -0.04769076779484749
          ]
        }
      },
      "waysOut": {
        "1e063:Dragonborn.esm": {
          "room": "1dd03:Dragonborn.esm",
          "why": "the door behind the last hall; inside, it leads out"
        }
      },
      "copies": {
        "4": {
          "first": "554000",
          "cells": {
            "142fa:Dragonborn.esm": "554000:Thornswood-Content.esp",
            "1d502:Dragonborn.esm": "554001:Thornswood-Content.esp",
            "1dd03:Dragonborn.esm": "554002:Thornswood-Content.esp",
            "1dd04:Dragonborn.esm": "554003:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "3": [
          "dwarven",
          "riekling"
        ],
        "4": [
          "dwarven",
          "spider"
        ]
      },
      "bosses": {
        "3": {
          "word": "a mounted riekling chief",
          "base": "25e19:Dragonborn.esm"
        },
        "4": {
          "word": "a Dwarven centurion",
          "base": "10fce6:Skyrim.esm",
          "ambush": "10fce7:Skyrim.esm"
        }
      },
      "notBoss": {
        "1de79:Dragonborn.esm": "Skyrim marks more than one boss here; the place has one, which stands nearest its end chest."
      }
    },
    {
      "name": "White Ridge Barrow",
      "hold": "Solstheim",
      "location": "142bc:Dragonborn.esm",
      "tiers": [
        3,
        4
      ],
      "cells": [
        "142ed:Dragonborn.esm",
        "3c7f5:Dragonborn.esm"
      ],
      "waysIn": {
        "197e9:Dragonborn.esm": {
          "room": "142ed:Dragonborn.esm",
          "pos": [
            9702.7392578125,
            835.3861083984375,
            1024.0
          ],
          "rot": [
            0.0,
            0.0,
            -1.1707963943481445
          ]
        }
      },
      "waysOut": {
        "33c3d:Dragonborn.esm": {
          "room": "3c7f5:Dragonborn.esm",
          "why": "the door behind the last hall, locked from inside; it leads out"
        }
      },
      "copies": {
        "4": {
          "first": "558000",
          "cells": {
            "142ed:Dragonborn.esm": "558000:Thornswood-Content.esp",
            "3c7f5:Dragonborn.esm": "558001:Thornswood-Content.esp"
          }
        }
      },
      "enemies": {
        "3": [
          "spider",
          "skeleton",
          "bandit"
        ],
        "4": [
          "spider",
          "draugr",
          "skeleton"
        ]
      },
      "bosses": {
        "3": {
          "word": "a bandit chief",
          "base": "3df17:Skyrim.esm",
          "ambush": "f31e2:Skyrim.esm"
        },
        "4": {
          "word": "a dragon priest",
          "base": "2025c:Skyrim.esm"
        }
      },
      "bossChest": {
        "ref": "280b7:Dragonborn.esm",
        "base": "20671:Skyrim.esm",
        "why": "The chest at the end, which Skyrim does not mark as one."
      }
    }
  ]
},
"dungeon-work.json":{
  "about": "The guild's work in the tier 3 and 4 dungeons (#10510). One row is one work, done once for each account. id never changes once it is on a server: it is what a character's record keeps. place and tier are a row of dungeon-tiers.json, or of dungeon-camps.json for an outdoor camp. role is the guild trader who gives it, in the place's own hold unless hold names another. story is what they say of it, one to three sentences; game/gamemode/custom-quests.ts adds what to do, what guards the end chest, and where to return, and pays the tier's pay unless gold says another. With nothing more the work is to beat what guards the end chest and open it. kills asks for that many of anything there instead, and for the end chest as well with chest. fetch names the guild token that lies in the end chest: satchel, ledger, signet, locket, case, dispatch or seal. room names the one room of the place whose end chest counts, for a place with another end chest that nothing guards. after names the work that has to be finished first, whose tier door stays shut until it is; a camp has no door, so its work takes none. Every tier 3 and 4 needs a row (game/tests/test-1621-quest-state.js), here or in custom-quests.ts.",
  "pay": { "3": 60, "4": 150 },
  "work": [
    {"id": "d-serpent-3", "place": "Serpent's Bluff Redoubt", "tier": 3, "role": "Alchemist", "name": "Feathers from the redoubt", "story": "A hagraven has settled in the redoubt with warlocks who keep her fed, and the herb pickers will not work the tundra below it while she lives."},
    {"id": "d-serpent-4", "place": "Serpent's Bluff Redoubt", "tier": 4, "role": "Alchemist", "name": "The hagraven's brew", "story": "The hagraven brews something the warlocks carry out by night. A gatherer went in to take some of it in a sealed case, and only the talk of it came back.", "fetch": "case"},
    {"id": "d-geirmund-3", "place": "Geirmund's Hall", "tier": 3, "role": "Smith", "name": "What the robbers carry", "story": "Bandits broke into Geirmund's Hall for what was buried there. They rob on the road as well, and their leader took a seal from the guild's strongbox.", "fetch": "seal"},
    {"id": "d-kilkreath-3", "place": "Kilkreath Ruins", "tier": 3, "role": "Enchanter", "name": "Malkoran's shades", "story": "Shades have been seen on the road below Kilkreath. A necromancer named Malkoran is making them out of the dead he finds there.", "kills": 6},
    {"id": "d-labyrinthian-3", "place": "Labyrinthian", "tier": 3, "role": "Enchanter", "name": "The school under the mountain", "story": "Mages once taught in Labyrinthian, and the dead who keep its halls have begun to come up to the road.", "kills": 8},
    {"id": "d-labyrinthian-4", "place": "Labyrinthian", "tier": 4, "role": "Enchanter", "name": "What the dead still teach", "story": "The guild paid a scholar to write down what is carved in the deep halls of Labyrinthian. The scholar did not come out. The ledger may still be there.", "fetch": "ledger"},
    {"id": "d-mzinchaleft-3", "place": "Mzinchaleft", "tier": 3, "role": "Smith", "name": "Lights in the old halls", "story": "There are lights in Mzinchaleft at night. Warlocks are taking the metal the guild has the claim to and raising the dead to carry it."},
    {"id": "d-mzinchaleft-4", "place": "Mzinchaleft", "tier": 4, "role": "Smith", "name": "The centurion", "story": "With the warlocks beaten the way down is open, and something large has woken below. The Falmer have come up to it from the dark.", "kills": 10, "chest": true, "after": "d-mzinchaleft-3"},
    {"id": "d-respite-3", "place": "Dead Men's Respite", "tier": 3, "role": "Woodworker", "name": "No rest at the Respite", "story": "The guild's woodcutters hear knocking from inside Dead Men's Respite and will not cut near it any more.", "kills": 6},
    {"id": "d-respite-4", "place": "Dead Men's Respite", "tier": 4, "role": "Alchemist", "name": "The lord of the Respite", "story": "Warlocks have gone into Dead Men's Respite to learn from the dead, and one of the old lords has answered them."},
    {"id": "d-dimhollow-3", "place": "Dimhollow Crypt", "tier": 3, "role": "Alchemist", "name": "Blood on the snow", "story": "Travelers on the road past Dimhollow are found pale and cold, with no wound but two small marks."},
    {"id": "d-dimhollow-4", "place": "Dimhollow Crypt", "tier": 4, "role": "Enchanter", "name": "The master of Dimhollow", "story": "The vampires in Dimhollow Crypt have a master again, and more of them come to the crypt each night.", "kills": 10, "chest": true},
    {"id": "d-nightcaller-3", "place": "Nightcaller Temple", "tier": 3, "role": "Alchemist", "name": "Bad dreams in Dawnstar", "story": "Nobody in Dawnstar sleeps well. The priests of Vaermina in the tower above the town are the reason, and no draught the guild sells helps.", "kills": 6},
    {"id": "d-nightcaller-4", "place": "Nightcaller Temple", "tier": 4, "role": "Enchanter", "name": "The keepers of the dream", "story": "The priests of Vaermina have a new leader, and the dreams in Dawnstar have begun to agree with each other."},
    {"id": "d-dustman-3", "place": "Dustman's Cairn", "tier": 3, "role": "Smith", "name": "Old iron in the cairn", "story": "The dead of Dustman's Cairn were buried with their arms, and one of their lords is up and handing them out.", "room": "2a03a:Skyrim.esm"},
    {"id": "d-hobs-fall-3", "place": "Hob's Fall Cave", "tier": 3, "role": "Alchemist", "name": "The bodies from the shore", "story": "The sea leaves the drowned on the shore below Hob's Fall Cave. Lately they are gone by morning, and the tracks lead up to the cave."},
    {"id": "d-korvanjund-3", "place": "Korvanjund", "tier": 3, "role": "Smith", "name": "The old kings' iron", "story": "Korvanjund was built for kings, and the lord who guards their hall has woken with the dead of his house."},
    {"id": "d-korvanjund-4", "place": "Korvanjund", "tier": 4, "role": "Smith", "name": "Banners in the dark", "story": "Stormcloaks who will not accept the peace are holding Korvanjund under a commander of their own. They stopped a guild courier and kept the dispatch.", "fetch": "dispatch"},
    {"id": "d-graywinter-3", "place": "Graywinter Watch", "tier": 3, "role": "Cook", "name": "Trolls on the goat path", "story": "Trolls have moved into Graywinter Watch, and the herders who sell the guild its cheese have lost half their goats.", "kills": 3},
    {"id": "d-redoran-3", "place": "Redoran's Retreat", "tier": 3, "role": "Tailor", "name": "The stolen patterns", "story": "Bandits stopped a guild cart on the tundra and carried a satchel of patterns into Redoran's Retreat. The cloth can be woven again. The patterns cannot.", "fetch": "satchel"},
    {"id": "d-redoran-4", "place": "Redoran's Retreat", "tier": 4, "role": "Tailor", "name": "The chief of the Retreat", "story": "The bandits at Redoran's Retreat have a stronger chief, and every cart west of Whiterun now pays them to pass.", "kills": 8, "chest": true},
    {"id": "d-broken-fang-3", "place": "Broken Fang Cave", "tier": 3, "role": "Enchanter", "name": "Bones that walk", "story": "Bones have been walking the tundra near Broken Fang Cave. Somebody inside is sending them out."},
    {"id": "d-broken-fang-4", "place": "Broken Fang Cave", "tier": 4, "role": "Enchanter", "name": "The necromancer's ledger", "story": "A necromancer in Broken Fang Cave buys soul gems from the guild under false names. The ledger that proves it is in there.", "fetch": "ledger"},
    {"id": "d-brittleshin-3", "place": "Brittleshin Pass", "tier": 3, "role": "Woodworker", "name": "The pass under the hills", "story": "The timber carts saved a day by the pass under the hills until a necromancer closed it with the dead.", "kills": 6},
    {"id": "d-cold-rock-3", "place": "Cold Rock Pass", "tier": 3, "role": "Tailor", "name": "Hides from Cold Rock", "story": "Beasts have made their dens all through Cold Rock Pass, and the drovers who bring in the guild's hides go the long way round.", "kills": 5},
    {"id": "d-cold-rock-4", "place": "Cold Rock Pass", "tier": 4, "role": "Cook", "name": "The stores in the pass", "story": "The drovers left a winter's stores in a chest in Cold Rock Pass, and stronger beasts than before have settled around it."},
    {"id": "d-movarth-3", "place": "Movarth's Lair", "tier": 3, "role": "Cook", "name": "The missing of Morthal", "story": "People have gone missing from Morthal, always at night and always from the houses at the edge of the marsh. A cave to the north is where the tracks stop."},
    {"id": "d-movarth-4", "place": "Movarth's Lair", "tier": 4, "role": "Cook", "name": "The rest of the brood", "story": "The vampires of Movarth's Lair were not alone. The rest of the brood keeps deeper in the cave, with the dead they have raised to guard them.", "kills": 10, "chest": true, "after": "d-movarth-3"},
    {"id": "d-brood-3", "place": "Brood Cavern", "tier": 3, "role": "Tailor", "name": "Silk and strangers", "story": "The bandits in Brood Cavern sell what they rob to strangers in fine robes, and the guild's silk is part of it."},
    {"id": "d-brood-4", "place": "Brood Cavern", "tier": 4, "role": "Tailor", "name": "The strangers' dispatch", "story": "The strangers at Brood Cavern are Thalmor agents. They took a sealed dispatch from the guild, and it must not leave the marsh.", "fetch": "dispatch"},
    {"id": "d-orotheim-3", "place": "Orotheim", "tier": 3, "role": "Woodworker", "name": "Smoke over Orotheim", "story": "Deserters have joined the bandits at Orotheim, and they burn the timber the guild has already paid for.", "kills": 6},
    {"id": "d-orotheim-4", "place": "Orotheim", "tier": 4, "role": "Smith", "name": "The chief at Orotheim", "story": "The chief at Orotheim has bought better armor for the whole band, and wolves to watch the way in."},
    {"id": "d-silverdrift-3", "place": "Silverdrift Lair", "tier": 3, "role": "Woodworker", "name": "The winter's orders", "story": "A timber buyer took shelter from a storm at Silverdrift Lair and did not come out. The satchel with the winter's orders is still in there.", "fetch": "satchel"},
    {"id": "d-silverdrift-4", "place": "Silverdrift Lair", "tier": 4, "role": "Tailor", "name": "The lord in the drift", "story": "Warlocks have dug their way to a lord of the dead in Silverdrift Lair, and furs hung to dry a mile away are found cut to strips."},
    {"id": "d-frostmere-3", "place": "Frostmere Crypt", "tier": 3, "role": "Tailor", "name": "Pale lights", "story": "Pale lights over the snow have led two of the guild's trappers to Frostmere Crypt. Neither has come home."},
    {"id": "d-frostmere-4", "place": "Frostmere Crypt", "tier": 4, "role": "Alchemist", "name": "The lady of the crypt", "story": "The lights at Frostmere Crypt follow a pale lady, and she has called more of them to her since the snow came.", "kills": 8, "chest": true},
    {"id": "d-ironbind-3", "place": "Ironbind Barrow", "tier": 3, "role": "Smith", "name": "The warlord's barrow", "story": "The warlord in Ironbind Barrow was buried with a guard, and the guard has started to leave the barrow."},
    {"id": "d-cracked-tusk-3", "place": "Cracked Tusk Keep", "tier": 3, "role": "Smith", "name": "Tusks at the gate", "story": "Orcs and bandits hold Cracked Tusk Keep together and take a share of every load of ore that passes it.", "kills": 6},
    {"id": "d-cracked-tusk-4", "place": "Cracked Tusk Keep", "tier": 4, "role": "Smith", "name": "The vault at Cracked Tusk", "story": "The orc chief of Cracked Tusk Keep took a guild signet from a smith on the road, and buys ore on the guild's credit with it.", "fetch": "signet"},
    {"id": "d-shriekwind-3", "place": "Shriekwind Bastion", "tier": 3, "role": "Alchemist", "name": "Bitten in the night", "story": "Three people in Falkreath have come to be cured of the same bite in one week. The vampires of Shriekwind Bastion are above the town.", "kills": 6},
    {"id": "d-shriekwind-4", "place": "Shriekwind Bastion", "tier": 4, "role": "Alchemist", "name": "The master of the bastion", "story": "A master vampire has come to Shriekwind Bastion and set the dead on its stairs, and warlocks have come to serve."},
    {"id": "d-ilinalta-3", "place": "Ilinalta's Deep", "tier": 3, "role": "Woodworker", "name": "The drowned fort", "story": "The fort sank into Lake Ilinalta long ago, and the boats that go near it now come back with nobody aboard.", "room": "15258:Skyrim.esm"},
    {"id": "d-ilinalta-4", "place": "Ilinalta's Deep", "tier": 4, "role": "Enchanter", "name": "Names in the water", "story": "The necromancer in Ilinalta's Deep keeps a ledger of everybody taken from the lake shore. Their families have asked the guild for it.", "room": "15258:Skyrim.esm", "fetch": "ledger"},
    {"id": "d-dunstad-3", "place": "Fort Dunstad", "tier": 3, "role": "Cook", "name": "Toll on the north road", "story": "The road to Dawnstar runs through Fort Dunstad, and the bandits there take their toll in food.", "kills": 8},
    {"id": "d-dunstad-4", "place": "Fort Dunstad", "tier": 4, "role": "Cook", "name": "The stores of Dunstad", "story": "The bandits of Fort Dunstad write down every cart they have robbed. With their ledger the guild can pay the drivers back.", "fetch": "ledger"},
    {"id": "d-kolbjorn-4", "place": "Kolbjorn Barrow", "tier": 4, "role": "Smith", "name": "The priest under the ash", "story": "The ash has been dug away from Kolbjorn Barrow, and the dragon priest who was buried under it is awake."},
    {"id": "d-bloated-man-3", "place": "Bloated Man's Grotto", "tier": 3, "role": "Tailor", "name": "The hunters' grotto", "story": "A werewolf hunts from Bloated Man's Grotto with a pack of wolves, and no trapper will go in for the skins."},
    {"id": "d-bloated-man-4", "place": "Bloated Man's Grotto", "tier": 4, "role": "Tailor", "name": "What the moon left", "story": "The beast now in Bloated Man's Grotto no longer remembers that it was ever a person, and a spriggan stands with it."},
    {"id": "d-silent-moons-3", "place": "Silent Moons Camp", "tier": 3, "role": "Smith", "name": "The renegades' forge", "story": "A renegade captain and hired blades hold Silent Moons Camp and the old forge there, and they arm anybody who pays."},
    {"id": "d-swindler-3", "place": "Swindler's Den", "tier": 3, "role": "Cook", "name": "Bread for deserters", "story": "Deserters in Swindler's Den took a signet from a guild runner, and the bakers have been sending bread out on its word ever since.", "fetch": "signet"},
    {"id": "d-rannveig-3", "place": "Rannveig's Fast", "tier": 3, "role": "Enchanter", "name": "The unwilling ghosts", "story": "The ghosts at Rannveig's Fast beg pardon as they strike. A necromancer has bound them there."},
    {"id": "d-rannveig-4", "place": "Rannveig's Fast", "tier": 4, "role": "Alchemist", "name": "A gatherer at the Fast", "story": "A gatherer went into Rannveig's Fast for the mushrooms that grow there. The guild wants the gatherer's satchel back, for the family.", "fetch": "satchel"},
    {"id": "d-fellglow-3", "place": "Fellglow Keep", "tier": 3, "role": "Enchanter", "name": "The dead of Fellglow", "story": "The mages of Fellglow Keep are gone and what they raised is not. Past its lord lies the way to the rooms they kept shut."},
    {"id": "d-fellglow-4", "place": "Fellglow Keep", "tier": 4, "role": "Enchanter", "name": "The Caller", "story": "The way to the shut rooms of Fellglow Keep is known now. The mage who ruled there was named the Caller, and death has not ended it.", "after": "d-fellglow-3"},
    {"id": "d-darkshade-3", "place": "Darkshade", "tier": 3, "role": "Woodworker", "name": "Axes in the dark", "story": "Bandits in Darkshade take the axes from the guild's woodcutters and sell them back the next day."},
    {"id": "d-ustengrav-3", "place": "Ustengrav", "tier": 3, "role": "Alchemist", "name": "Robbers in Ustengrav", "story": "Bandits dug into Ustengrav for its gold and woke the lord of the tomb. Now neither will let anybody near the marsh there."},
    {"id": "d-ustengrav-4", "place": "Ustengrav", "tier": 4, "role": "Enchanter", "name": "The deeper tomb", "story": "A necromancer has gone below the tomb at Ustengrav, wearing a locket that was made for the guild and never paid for.", "fetch": "locket"},
    {"id": "d-dagon-3", "place": "Shrine of Mehrunes Dagon", "tier": 3, "role": "Enchanter", "name": "Red robes on the mountain", "story": "People in the red robes of the Mythic Dawn climb to the shrine of Mehrunes Dagon, and Dremora come down to meet them.", "kills": 4},
    {"id": "d-dagon-4", "place": "Shrine of Mehrunes Dagon", "tier": 4, "role": "Enchanter", "name": "The lord at the shrine", "story": "A Dremora lord has answered the Mythic Dawn and stands in the shrine of Mehrunes Dagon as its keeper."},
    {"id": "d-brinehammer-3", "place": "Wreck of the Brinehammer", "tier": 3, "role": "Cook", "name": "Salt from the wreck", "story": "The Brinehammer went down with a hold full of salt the guild had paid for. The crew is gone, and crabs, skeevers and horkers have moved in.", "kills": 8},
    {"id": "d-high-gate-3", "place": "High Gate Ruins", "tier": 3, "role": "Alchemist", "name": "Past the high gate", "story": "A necromancer has got past the gate at High Gate Ruins and is waking whoever lies behind it."},
    {"id": "d-sanctuary-3", "place": "Dawnstar Sanctuary", "tier": 3, "role": "Tailor", "name": "The black door", "story": "Killers who answer to nobody are hiding behind the black door on the shore at Dawnstar. Their leader has started taking work in the town."},
    {"id": "d-sanctuary-4", "place": "Dawnstar Sanctuary", "tier": 4, "role": "Tailor", "name": "The next name", "story": "A Legion officer who would not lay down arms now pays the killers behind the black door. A sealed dispatch says whose name is next.", "fetch": "dispatch"},
    {"id": "d-yngvild-3", "place": "Yngvild", "tier": 3, "role": "Cook", "name": "Empty graves", "story": "Fresh graves outside Dawnstar were found empty. The tracks go out over the ice to Yngvild."},
    {"id": "d-irkngthand-3", "place": "Irkngthand", "tier": 3, "role": "Smith", "name": "The warlord under the ruin", "story": "The Falmer under Irkngthand have a warlord, and the metal hunters who sell to the guild have stopped coming back.", "room": "527f2:Skyrim.esm"},
    {"id": "d-shrouded-grove-3", "place": "Shrouded Grove", "tier": 3, "role": "Woodworker", "name": "The grove fights back", "story": "The guild cut one tree too many near Shrouded Grove. Its spriggans and its bears have not stopped at the tree line since."},
    {"id": "d-volunruud-3", "place": "Volunruud", "tier": 3, "role": "Smith", "name": "The outer tomb", "story": "The lord of Volunruud keeps the way to the older tomb behind it. The guild wants to know if the way can be opened."},
    {"id": "d-volunruud-4", "place": "Volunruud", "tier": 4, "role": "Smith", "name": "The elder tomb", "story": "The way into the elder tomb of Volunruud is open, and the one it was built for has woken with the whole of his guard.", "kills": 10, "chest": true, "after": "d-volunruud-3"},
    {"id": "d-southfringe-3", "place": "Southfringe Sanctum", "tier": 3, "role": "Enchanter", "name": "The sanctum in the south", "story": "The spellcasters of Southfringe Sanctum fell out, and the one who was left is a necromancer with a good many servants."},
    {"id": "d-north-skybound-3", "place": "North Skybound Watch", "tier": 3, "role": "Woodworker", "name": "Fire on the high watch", "story": "The bandits on North Skybound Watch have a necromancer with them, and they took the satchel of a guild surveyor who camped below.", "fetch": "satchel"},
    {"id": "d-greywater-3", "place": "Greywater Grotto", "tier": 3, "role": "Cook", "name": "Bear country", "story": "Bears and sabre cats have the run of Greywater Grotto, and nobody picks berries on that side of the hills now.", "kills": 3},
    {"id": "d-bloodlet-3", "place": "Bloodlet Throne", "tier": 3, "role": "Cook", "name": "The locket at the throne", "story": "One of the guild's cooks went out for snowberries and was carried off to Bloodlet Throne. The family asks for the guild locket the cook wore.", "fetch": "locket"},
    {"id": "d-bloodlet-4", "place": "Bloodlet Throne", "tier": 4, "role": "Alchemist", "name": "The throne itself", "story": "The vampires at Bloodlet Throne hold court there, and they keep people the way a farm keeps cattle.", "kills": 8, "chest": true},
    {"id": "d-bonechill-3", "place": "Bonechill Passage", "tier": 3, "role": "Tailor", "name": "Furs from Bonechill", "story": "The best winter furs come through Bonechill Passage, when anybody can get through it. This year the beasts have it.", "kills": 3},
    {"id": "d-bonechill-4", "place": "Bonechill Passage", "tier": 4, "role": "Cook", "name": "Trolls in the passage", "story": "Frost trolls have followed the bears into Bonechill Passage and sit on the stores the last caravan left behind."},
    {"id": "d-halldir-3", "place": "Halldir's Cairn", "tier": 3, "role": "Alchemist", "name": "Voices at the cairn", "story": "People who pass Halldir's Cairn hear their own names called from inside. A few have gone in to answer."},
    {"id": "d-halldir-4", "place": "Halldir's Cairn", "tier": 4, "role": "Alchemist", "name": "Halldir himself", "story": "The voice at the cairn was not only hers. Halldir is still in there, and with her gone once he has begun to call for himself.", "after": "d-halldir-3"},
    {"id": "d-ansilvund-3", "place": "Ansilvund", "tier": 3, "role": "Enchanter", "name": "The diggers at Ansilvund", "story": "Mages have dug their way into the barrow at Ansilvund, and the dead now dig for them."},
    {"id": "d-gallows-3", "place": "Gallows Rock", "tier": 3, "role": "Tailor", "name": "Loose at Gallows Rock", "story": "The Silver Hand kept werewolves in cages at Gallows Rock. The cages are open now, and what was in them hunts the road to Windhelm.", "kills": 6},
    {"id": "d-mzulft-3", "place": "Mzulft", "tier": 3, "role": "Smith", "name": "Steam over Mzulft", "story": "Steam has been rising from Mzulft since the thaw. Its machines are running again, and they do not know a metal hunter from a thief."},
    {"id": "d-mzulft-4", "place": "Mzulft", "tier": 4, "role": "Smith", "name": "A case from the mountain", "story": "The guild sent a crew into Mzulft with a sealed case of tools made for the work. The Falmer have come up through the floors since, and the crew left the case behind.", "fetch": "case"},
    {"id": "d-broken-oar-3", "place": "Broken Oar Grotto", "tier": 3, "role": "Cook", "name": "What the smugglers land", "story": "Smugglers bring wine into Broken Oar Grotto past the guild's stewards, and now they keep mages to hide the boats. The ledger they keep names their buyers.", "fetch": "ledger"},
    {"id": "d-potema-3", "place": "Potema's Catacombs", "tier": 3, "role": "Alchemist", "name": "Under the temple", "story": "There are vampires in the catacombs under the Temple of the Divines. Solitude buries its dead above them."},
    {"id": "d-volskygge-3", "place": "Volskygge", "tier": 3, "role": "Woodworker", "name": "The stair through the mountain", "story": "Volskygge has a stair that comes out on the mountain top. Bandits hold it, and they roll the guild's own logs down on the carts below."},
    {"id": "d-volskygge-4", "place": "Volskygge", "tier": 4, "role": "Enchanter", "name": "The priest above Volskygge", "story": "With each new moon a light is seen on the mountain above Volskygge. A dragon priest is buried there, and he is no longer lying down.", "kills": 8, "chest": true},
    {"id": "d-frostflow-3", "place": "Frostflow Lighthouse", "tier": 3, "role": "Cook", "name": "No light at Frostflow", "story": "The lamp at Frostflow Lighthouse has gone out and two boats have been lost. Bandits took the house, and then found out what lives under it."},
    {"id": "d-saarthal-3", "place": "Saarthal", "tier": 3, "role": "Alchemist", "name": "Uninvited scholars", "story": "Mages the College will not own to have gone into Saarthal and are waking the dead of the old city to ask them questions."},
    {"id": "d-alftand-3", "place": "Alftand", "tier": 3, "role": "Smith", "name": "The ruin in the ice", "story": "The glacier has moved and opened Alftand wider. Its machines walk out on the ice at night and do not all go back.", "kills": 6},
    {"id": "d-alftand-4", "place": "Alftand", "tier": 4, "role": "Smith", "name": "The last camp in Alftand", "story": "The guild paid for a dig in Alftand and heard no more of it. The ledger of the dig is down there, past the Falmer.", "fetch": "ledger"},
    {"id": "d-nchuand-3", "place": "Nchuand-Zel", "tier": 3, "role": "Smith", "name": "Under the keep", "story": "There is knocking under Understone Keep. It comes from Nchuand-Zel, and the warlord of the Falmer there is said to be counting doors."},
    {"id": "d-valthume-3", "place": "Valthume", "tier": 3, "role": "Alchemist", "name": "The sleeper in Valthume", "story": "Mages have gone into Valthume to serve the dragon priest who is buried there, and the shepherds near it have all had the same dream."},
    {"id": "d-ragnvald-3", "place": "Ragnvald", "tier": 3, "role": "Tailor", "name": "The way up to Ragnvald", "story": "The Forsworn have taken the outer halls of Ragnvald, and nobody has gone up to the great hall since. The guild wants the way opened."},
    {"id": "d-ragnvald-4", "place": "Ragnvald", "tier": 4, "role": "Enchanter", "name": "The hall of Ragnvald", "story": "The way to the great hall of Ragnvald is open. The dragon priest there has woken with his household, and the dead of the mountain are walking to him.", "after": "d-ragnvald-3", "kills": 8, "chest": true},
    {"id": "d-bthardamz-3", "place": "Bthardamz", "tier": 3, "role": "Smith", "name": "Six halls of brass", "story": "Bthardamz has more metal in it than all of Markarth. Its machines have begun to come out and take back what was carried off.", "kills": 8},
    {"id": "d-bthardamz-4", "place": "Bthardamz", "tier": 4, "role": "Woodworker", "name": "The Falmer of Bthardamz", "story": "The Falmer have broken into the deepest hall of Bthardamz under a warlord. A guild surveyor hid a dispatch with the plan of the halls there before the lamps went out.", "fetch": "dispatch"},
    {"id": "d-deepwood-3", "place": "Deepwood Redoubt and Hag's End", "tier": 3, "role": "Cook", "name": "The hidden valley", "story": "The Forsworn who burn farms in the north of the Reach go home to a valley nobody could find. A goatherd has found it."},
    {"id": "d-deepwood-4", "place": "Deepwood Redoubt and Hag's End", "tier": 4, "role": "Alchemist", "name": "The hagraven of Hag's End", "story": "The Forsworn of the hidden valley take their orders from the hall above it. The hagraven there wears a locket she took from the guild's own herbalist.", "fetch": "locket"},
    {"id": "d-angarvunde-3", "place": "Angarvunde", "tier": 3, "role": "Smith", "name": "Treasure hunters", "story": "Treasure hunters opened Angarvunde and bandits followed them in. They found a guild seal on one of the hunters and have been signing for goods with it.", "fetch": "seal"},
    {"id": "d-redwater-3", "place": "Redwater Den", "tier": 3, "role": "Alchemist", "name": "Bad skooma", "story": "People who drink at Redwater Den are found days later with no blood in them. A necromancer there has a use for whoever is left over."},
    {"id": "d-forelhost-3", "place": "Forelhost", "tier": 3, "role": "Enchanter", "name": "The last fortress", "story": "The dragon cult died in Forelhost sooner than open its doors. The guild wants to know what they were keeping in, and a draugr lord stands in the way."},
    {"id": "d-forelhost-4", "place": "Forelhost", "tier": 4, "role": "Enchanter", "name": "What the cult kept", "story": "Now it is known what the cult shut itself in with. The dragon priest of Forelhost is awake, and the ghosts of the cult still serve him.", "after": "d-forelhost-3"},
    {"id": "d-avanchnzel-3", "place": "Avanchnzel", "tier": 3, "role": "Woodworker", "name": "The bandits in the brass", "story": "Bandits have moved into Avanchnzel and learned which floors are safe. They took a guild satchel off a carter and use the maps in it to pick their roads.", "fetch": "satchel"},
    {"id": "d-avanchnzel-4", "place": "Avanchnzel", "tier": 4, "role": "Smith", "name": "What the bandits woke", "story": "Something in Avanchnzel was running all this time, waiting to be needed. The hills shake when it walks."},
    {"id": "d-karstaag-3", "place": "Castle Karstaag Ruins", "tier": 3, "role": "Tailor", "name": "The castle in the ice", "story": "Frost trolls have moved in with the rieklings at Castle Karstaag, and the hunters of the Skaal have lost their best ground to them.", "kills": 6},
    {"id": "d-miraak-3", "place": "Temple of Miraak", "tier": 3, "role": "Enchanter", "name": "Those who still kneel", "story": "There are people in masks at the Temple of Miraak who say their master is only away. They ask sleepers in Raven Rock to come and build for him."},
    {"id": "d-fahlbtharz-3", "place": "Fahlbtharz", "tier": 3, "role": "Woodworker", "name": "Rieklings on the stairs", "story": "Rieklings have found a way into Fahlbtharz and ride about in it as if it were theirs. They carry off every plank and nail left near the shore."},
    {"id": "d-fahlbtharz-4", "place": "Fahlbtharz", "tier": 4, "role": "Smith", "name": "The halls of Fahlbtharz", "story": "The deepest hall of Fahlbtharz has started up by itself, and what stands guard in it was built for more than rieklings.", "kills": 8, "chest": true},
    {"id": "d-white-ridge-3", "place": "White Ridge Barrow", "tier": 3, "role": "Tailor", "name": "Spiders for sale", "story": "Somebody in White Ridge Barrow breeds spiders, and bandits carry them down the mountain to sell. One got loose in Skaal Village.", "kills": 6},
    {"id": "d-white-ridge-4", "place": "White Ridge Barrow", "tier": 4, "role": "Alchemist", "name": "The priest of the ridge", "story": "The spiders of White Ridge Barrow have spun shut every way in but one. The dragon priest at the end of the barrow left that one open."},
    {"id": "d-knifepoint-3", "place": "Knifepoint Ridge", "tier": 3, "role": "Smith", "name": "Ebony for Boethiah", "story": "Followers of Boethiah have taken the mine at Knifepoint Ridge and make its ebony into blades for each other's backs.", "kills": 6},
    {"id": "d-knifepoint-4", "place": "Knifepoint Ridge", "tier": 4, "role": "Smith", "name": "The priest of the Ridge", "story": "Those left at Knifepoint Ridge are the ones who killed the rest. A priest of Boethiah has chosen them, and the way they went in is known now.", "after": "d-knifepoint-3"},
    {"id": "d-moss-mother-3", "place": "Moss Mother Cavern", "tier": 3, "role": "Woodworker", "name": "Bears in the wood", "story": "The bears of Moss Mother Cavern have learned what time the woodcutters eat.", "kills": 3},
    {"id": "d-moss-mother-4", "place": "Moss Mother Cavern", "tier": 4, "role": "Woodworker", "name": "The camp in the cavern", "story": "The woodcutters kept their pay in a chest in Moss Mother Cavern until the biggest bears in the hold moved in on top of it."},
    {"id": "d-ancestor-4", "place": "Ancestor Glade", "tier": 4, "role": "Enchanter", "name": "The earth mother", "story": "The spriggans of Ancestor Glade have an earth mother with them. Nobody who has gone in for the moths has come out."},
    {"id": "d-hamvir-3", "place": "Hamvir's Rest", "tier": 3, "role": "Woodworker", "name": "Webs over the graves", "story": "Spiders have spun over the old graves at Hamvir's Rest, and the dead get up whenever a strand is cut. The timber carts go the long way round it now.", "kills": 8},
    {"id": "d-hamvir-4", "place": "Hamvir's Rest", "tier": 4, "role": "Smith", "name": "Who wakes the graves", "story": "Necromancers have come to Hamvir's Rest for the dead who are buried there. They robbed a guild runner on the way and took the signet the runner carried.", "fetch": "signet"},
    {"id": "d-robbers-gorge-3", "place": "Robber's Gorge", "tier": 3, "role": "Tailor", "name": "The toll at the gorge", "story": "The bandits of Robber's Gorge stop every cart on the road below them. The last one carried the guild's cloth and the ledger it was written down in.", "fetch": "ledger"},
    {"id": "d-eldersblood-3", "place": "Eldersblood Peak", "tier": 3, "role": "Cook", "name": "The top of the peak", "story": "Frost trolls have settled on Eldersblood Peak with ice wolves and spiders below them. The hunters who sell the guild its goat meat have stopped going up."},
    {"id": "d-skyborn-3", "place": "Skyborn Altar", "tier": 3, "role": "Alchemist", "name": "Lights at the altar", "story": "Lights dance at Skyborn Altar after dark. The herb pickers who follow them up the mountain do not come down again."},
    {"id": "d-skyborn-4", "place": "Skyborn Altar", "tier": 4, "role": "Enchanter", "name": "The mage on the mountain", "story": "There are more wisps at Skyborn Altar than anybody has counted before. A mage of the guild went up to learn what draws them, and all we ask for now is the locket the mage wore.", "fetch": "locket"},
    {"id": "d-talking-stone-3", "place": "Talking Stone Camp", "tier": 3, "role": "Woodworker", "name": "Giants at the stones", "story": "Giants have brought their herd to Talking Stone Camp. The mammoths strip the bark from every tree they pass, and the woodcutters will not go near them."},
    {"id": "d-stonehill-3", "place": "Stonehill Bluff", "tier": 3, "role": "Cook", "name": "The drover's satchel", "story": "The giants on Stonehill Bluff took four cows from a guild drover. The drover went up to ask for them back, and left without the cows or the satchel.", "fetch": "satchel"},
    {"id": "d-hela-3", "place": "Hela's Folly", "tier": 3, "role": "Tailor", "name": "Cloth from the wreck", "story": "Hela's Folly was wrecked with the guild's cloth aboard. Bandits are picking over what is left of it, and horkers have settled all round them."},
    {"id": "d-hela-4", "place": "Hela's Folly", "tier": 4, "role": "Smith", "name": "The captain's case", "story": "The captain of Hela's Folly carried a sealed case for the guild. The bandits at the wreck have a stronger chief now, and there are too many slaughterfish in the water for our divers.", "fetch": "case"},
    {"id": "d-tumble-arch-3", "place": "Tumble Arch Pass", "tier": 3, "role": "Woodworker", "name": "The pass is shut", "story": "Snow bears and sabre cats have the run of Tumble Arch Pass, and ice wolves follow whoever gets by them. No timber has come through since.", "kills": 8},
    {"id": "d-blizzard-3", "place": "Blizzard Rest", "tier": 3, "role": "Alchemist", "name": "Bad neighbors", "story": "The giants at Blizzard Rest used to let the guild's gatherers pass. The last two came back running, and the one before them did not come back."},
    {"id": "d-falkreath-tower-3", "place": "Falkreath Watchtower", "tier": 3, "role": "Enchanter", "name": "The watch goes on", "story": "The dead of Falkreath Watchtower are standing watch again, bones and ghosts together. A necromancer has set them to it."},
    {"id": "d-evergreen-3", "place": "Evergreen Grove", "tier": 3, "role": "Cook", "name": "A matron in the grove", "story": "Nobody gathers in Evergreen Grove any more. The spriggans there have a matron with them now, and they come at anybody who breaks a twig."}
  ]
},
"event-stories.json":{
 "version": 1,
 "about": "What the people of a world event say and what comes of it (#9581), read by game/gamemode/event-story.ts, whose header says what each field is. Every story is of an event in world-events.json.",
 "stories": [
  {
   "event": "markarth-siege",
   "work": {
    "name": "The Siege of Markarth",
    "place": "Markarth",
    "from": "The Army of the Kingdom of Skyrim",
    "goals": [
     {
      "text": "Go to Karthwasten and speak with Suartez, the mine boss, with a party of five or more.",
      "done": "band"
     },
     {
      "text": "Free or question somebody who knows the city: a prisoner on the road or in the camp, or the stable-hand.",
      "done": "informed",
      "when": [
       "band"
      ]
     },
     {
      "text": "Find a way into Markarth that is not its gate.",
      "done": "way-known",
      "when": [
       "band"
      ]
     },
     {
      "text": "Defeat the patrol outside the walls, by the stables.",
      "done": "patrol-dead",
      "when": [
       "band"
      ]
     },
     {
      "text": "Burn the supplies below the wall.",
      "done": "cache-burned",
      "when": [
       "band"
      ]
     },
     {
      "text": "Silence the dwarven ballistas over the road.",
      "done": "ballistas-quiet",
      "when": [
       "band"
      ]
     },
     {
      "text": "Find out who holds the city, and where. The people who still live there know.",
      "done": "clues",
      "when": [
       "band"
      ]
     },
     {
      "text": "Defeat the leaders of the occupation: the bandit chief, the two hagravens and the three Briarhearts.",
      "done": "leaders-dead",
      "when": [
       "band"
      ]
     },
     {
      "text": "Stop the ritual: free the prisoners of Cidhna Mine, defeat the Briarheart there, and break what is bound at the shrine.",
      "done": "ritual-stopped",
      "when": [
       "knows-ritual"
      ]
     },
     {
      "text": "Take the records of the ritual.",
      "done": "records",
      "when": [
       "knows-ritual"
      ]
     },
     {
      "text": "Answer Maeric Blood-Reed in Understone Keep.",
      "done": "maeric-settled",
      "when": [
       "band"
      ]
     },
     {
      "text": "Pick the safe in Markarth's treasury.",
      "done": "won",
      "when": [
       "city-won"
      ]
     }
    ]
   },
   "people": {
    "suartez": [
     {
      "words": [
       "They call me Suartez. Ainethach ran this town until two years ago. He was my friend, and now I run it, a day's walk from the people who took Markarth.",
       "I hear things. Miners drink, and carters talk."
      ],
      "choices": [
       {
        "text": "What do the Forsworn want with Markarth?",
        "says": [
         "The Forsworn still cannot agree on what to do with Markarth.",
         "Some want an independent Reach kingdom again. Others want revenge against the Nords. And one group, the dangerous one, wants to make it a center of Daedric worship, necromancy and old blood rituals.",
         "Somebody ought to take advantage of that."
        ]
       },
       {
        "text": "Who still lives in the city?",
        "says": [
         "Not everyone in Markarth is Forsworn, or even a friend of theirs. Some work on because they must. Some may even want to help you take it back."
        ]
       },
       {
        "text": "How do we get in?",
        "says": [
         "Not by the gate, not first. Free somebody who has been inside: they march prisoners up the road, and they keep one in their camp. The hand at the stables has eyes too.",
         "Do what you can before you set foot in the city. Their patrol, their supplies, those dwarven ballistas. And do it quietly."
        ]
       },
       {
        "text": "We are ready to begin.",
        "join": true,
        "party": 5,
        "few": "I will not send you to die. Come back to me with a party of five or more.",
        "tell": [
         "band"
        ],
        "says": [
         "Then it is time. Free somebody who knows the city, weaken them outside the walls, and find a way in that is not the gate.",
         "Two of mine want to go with you, a miner and a hired blade. Ask them."
        ]
       }
      ]
     }
    ],
    "karth-resident": [
     {
      "words": [
       "My sister's family lived in Markarth. Some fled when it fell. The rest work for whoever holds the keep.",
       "They took the court first, and the Silver-Bloods after. Nobody is left there who gave the old orders."
      ],
      "choices": [
       {
        "text": "Do you know the city?",
        "says": [
         "I know it is stone on stone, with a door behind every waterfall. The dead lie under the keep, in halls older than the keep. There were always stories of a tunnel out."
        ]
       }
      ]
     }
    ],
    "karth-hands": [
     {
      "not": [
       "band"
      ],
      "words": [
       "Suartez says somebody is going to Markarth at last. Talk to him first. If he says it is time, we are coming."
      ]
     },
     {
      "if": [
       "band"
      ],
      "words": [
       "We heard. Say the word and we go."
      ],
      "choices": [
       {
        "text": "Go ahead of us, and wait near the stables.",
        "tell": [
         "recruited"
        ],
        "says": [
         "We will be in the rocks behind the stables, out of sight. Nobody will come up behind you while we stand there."
        ]
       }
      ]
     }
    ],
    "road-prisoner": [
     {
      "not": [
       "escort-dead"
      ],
      "words": [
       "Keep your voice down! They will cut my throat before they let me go."
      ]
     },
     {
      "if": [
       "escort-dead"
      ],
      "words": [
       "You came. I thought I would end under that mountain like the others."
      ],
      "choices": [
       {
        "text": "Cut the ropes.",
        "tell": [
         "road-freed"
        ],
        "says": [
         "It is best you try to sneak in. There are over a hundred Forsworn occupiers.",
         "Not many see the hagravens. But everyone in Markarth knows where the mercenary captain and the bandit chief are. The chief is a loudmouthed drunk, and the sellsword is feared almost as much as the Briarhearts.",
         "I am going where there are no Forsworn. Divines keep you."
        ]
       }
      ]
     }
    ],
    "camp-prisoner": [
     {
      "words": [
       "Quietly. They made me wind the ballistas over the road until my hands bled. Get me out of here and I will pay them back."
      ],
      "choices": [
       {
        "text": "Cut the ropes.",
        "tell": [
         "camp-freed"
        ],
        "says": [
         "I will not run. I am coming with you.",
         "I will be in the rocks behind the stables. Find me there. I know how those machines turn."
        ]
       }
      ]
     }
    ],
    "stable-hand": [
     {
      "not": [
       "stable-clear"
      ],
      "words": [
       "Not now. He is watching."
      ]
     },
     {
      "if": [
       "stable-clear"
      ],
      "words": [
       "Is he dead? Good. I will still have to sweep the stalls tomorrow, whoever sits in the keep.",
       "Ask what you want, and ask it fast."
      ],
      "choices": [
       {
        "text": "What do they keep out here?",
        "tell": [
         "stable-told"
        ],
        "says": [
         "Supplies, below the wall, south of the gate. Barrels by the workbench, and wooden arrows for the ballistas. It would go up in flames pretty well."
        ]
       },
       {
        "text": "Is there another way into the city?",
        "tell": [
         "stable-told",
         "way-known"
        ],
        "says": [
         "Behind the stables, up among the rocks. There is a slab under the brush. Push it toward the wall and then lift.",
         "It comes out among the dead, under the keep. I only ever went once."
        ]
       },
       {
        "text": "Come with us.",
        "says": [
         "And who feeds the horses? No. My work is here, no matter who is in charge of the city."
        ]
       }
      ]
     }
    ],
    "ready": [
     {
      "not": [
       "way-known"
      ],
      "words": [
       "The slab is here, under the brush, and it will not lift for us. The hand at the stables might know why."
      ]
     },
     {
      "if": [
       "way-known"
      ],
      "words": [
       "The way is open. We hold it here. Go, and come back out if it turns bad."
      ]
     }
    ],
    "ready-prisoner": [
     {
      "not": [
       "ballistas-out",
       "ballistas-off"
      ],
      "words": [
       "The ballistas still watch the road. Let me at them and they can watch somebody else."
      ],
      "choices": [
       {
        "text": "Turn them on the patrol below the gate.",
        "tell": [
         "ballistas-turned"
        ],
        "says": [
         "With pleasure. Keep your heads down."
        ]
       }
      ]
     },
     {
      "words": [
       "They are quiet now. That is the best sound I have heard in two years."
      ]
     }
    ],
    "siora": [
     {
      "not": [
       "siora-trusted",
       "siora-played"
      ],
      "words": [
       "You come to take our city. You know nothing of what you are taking.",
       "The old kings of the Reach were buried beneath these stones. Our ancestors bled for this land long before your Jarls drew their borders.",
       "But Mother Hroldis... she has forgotten why we fought."
      ],
      "choices": [
       {
        "text": "We trust you. What waits up there?",
        "tell": [
         "siora-trusted",
         "knows-ritual",
         "way-known"
        ],
        "says": [
         "If you wish to survive what waits inside Markarth, find the heart beneath the mountain. Destroy what she has made there.",
         "They take prisoners from Cidhna Mine and make Briarhearts of them, and they draw on the shrine in the Abandoned House to make them stronger. The records of it are in the mine.",
         "Break it, and I will speak for you to those of us who want the Reach and not her. There is a slab in the tunnel west of here, if you need a way out."
        ]
       },
       {
        "text": "Tell us more, then. (Pretend to be with her)",
        "tell": [
         "siora-played",
         "knows-ritual"
        ],
        "says": [
         "You smile too easily. But I will tell you, because she must be stopped.",
         "They take prisoners from Cidhna Mine and make Briarhearts of them. The shrine in the Abandoned House feeds it. Do not expect me to vouch for you."
        ]
       },
       {
        "text": "We do not deal with Forsworn.",
        "tell": [
         "siora-gone",
         "alarm"
        ],
        "says": [
         "Then you are what she says you are. They will know you are here."
        ]
       }
      ]
     },
     {
      "if": [
       "siora-trusted",
       "ritual-stopped"
      ],
      "words": [
       "You did it. I felt it stop, like a drum I had heard so long I forgot it was there.",
       "Go to Maeric. Tell him Siora Raven-Eye says the Reach can live without the hagravens. He will hear you."
      ]
     },
     {
      "words": [
       "Free the prisoners in the mine. Kill the Briarheart who guards it. Break what they bound at the shrine. Then we can talk of what comes after."
      ]
     }
    ],
    "defector": [
     {
      "not": [
       "knows-ritual"
      ],
      "words": [
       "Do not shout. I put my axe down. I did not fight for hagravens and altars.",
       "Some of us who forage for them feel the same. But nobody wants to be the first to say it."
      ]
     },
     {
      "if": [
       "knows-ritual"
      ],
      "words": [
       "You know what they do in the mine, then. You have seen it, or somebody who has."
      ],
      "choices": [
       {
        "text": "Tell the others. Take them home.",
        "tell": [
         "foragers-gone"
        ],
        "says": [
         "They will believe it from me. The foragers will be gone from the streets before you reach the stairs."
        ]
       }
      ]
     }
    ],
    "uneasy-sellsword": [
     {
      "not": [
       "knows-ritual"
      ],
      "words": [
       "Gathrik pays on time. That was enough, once.",
       "I signed on to guard a bank. Not to stand outside a door and listen to that. Show me I am wrong about what they do down there, or show me I am right."
      ]
     },
     {
      "if": [
       "knows-ritual"
      ],
      "words": [
       "So it is true. They use the prisoners."
      ],
      "choices": [
       {
        "text": "Then stop taking their gold. Get your people out.",
        "tell": [
         "mercs-gone"
        ],
        "says": [
         "Gathrik can guard his own vault. We are done here."
        ]
       }
      ]
     }
    ],
    "warrens-uneasy": [
     {
      "not": [
       "knows-ritual"
      ],
      "words": [
       "Easy. I only sleep down here.",
       "Claren says it is a good bargain, all the ale we want and a city to drink it in. Then people started going missing out of the Warrens."
      ]
     },
     {
      "if": [
       "knows-ritual"
      ],
      "words": [
       "Out of the Warrens and into the mine. I knew it. I told them."
      ],
      "choices": [
       {
        "text": "Then get your friends out before they are next.",
        "tell": [
         "outlaws-gone"
        ],
        "says": [
         "I do not have to be told twice. The Warrens are yours."
        ]
       }
      ]
     }
    ],
    "blacksmith": [
     {
      "not": [
       "tower-clear"
      ],
      "words": [
       "They want swords from me. I told them where to put their swords. Get rid of those three first."
      ]
     },
     {
      "if": [
       "tower-clear"
      ],
      "words": [
       "I have not seen the sky in two years."
      ],
      "choices": [
       {
        "text": "Cut the ropes.",
        "tell": [
         "smith-freed",
         "clue-bank"
        ],
        "says": [
         "The one called Gathrik sleeps in the treasury, on top of everything the Silver-Bloods left behind. He says a vault is the only wall in Markarth he trusts.",
         "The safe in there takes a pick, if you have the hands for it. But not while their leaders live. They would be on you before it turned."
        ]
       }
      ]
     }
    ],
    "mine-prisoners": [
     {
      "not": [
       "valthume-dead"
      ],
      "words": [
       "Do not come closer! The old one hears everything. While Valthume lives, nobody walks out of here."
      ]
     },
     {
      "if": [
       "valthume-dead"
      ],
      "words": [
       "She is dead? You are sure? They took the others one at a time. They came back with a briar where the heart was, or they did not come back."
      ],
      "choices": [
       {
        "text": "Go. The way out is clear.",
        "tell": [
         "prisoners-freed",
         "knows-ritual"
        ],
        "says": [
         "Their records are in the chest here. She wrote down every name. Do not let anybody forget them."
        ]
       }
      ]
     }
    ],
    "maeric": [
     {
      "words": [
       "So. The Nords have finally remembered that Markarth exists.",
       "Tell me, what have you come to restore? The Silver-Bloods? The Empire? Another Jarl sitting upon a throne built by Reachmen hands?",
       "You call this a liberation. I call it another invasion."
      ],
      "choices": [
       {
        "text": "Kneel, or die here.",
        "tell": [
         "maeric-fights"
        ],
        "says": [
         "I will not kneel."
        ]
       },
       {
        "text": "Your leaders are falling. Take your people and go, and nobody will stop you.",
        "if": [
         "leaders-broken"
        ],
        "tell": [
         "surrender"
        ],
        "says": [
         "Four of them dead, and the rest shut up with their altars. I can count.",
         "The Reachmen walk out, and Gathrik's hired blades with them. I will hold you to your word, as you will hold me to mine."
        ]
       },
       {
        "text": "Siora Raven-Eye sent us. The ritual is broken. Keep the Reach's place here under Skyrim's law, without the hagravens.",
        "if": [
         "siora-trusted",
         "ritual-stopped",
         "records"
        ],
        "tell": [
         "settlement"
        ],
        "says": [
         "You broke it. And you have her own records to show for it.",
         "I took this city for the Reach, not for what they made of it. If Skyrim will give Reachmen their seat in this keep, by name and by law, then the Reach has what it bled for.",
         "My people will stand down."
        ]
       },
       {
        "text": "We will come back.",
        "says": [
         "The door is behind you. It will not stay open."
        ]
       }
      ]
     }
    ],
    "maeric-peace": [
     {
      "words": [
       "It is done, then. I keep the chair until a court is named, Reachmen and Nords both, and Skyrim's seal goes on the paper.",
       "See to those who will not hear me. The hagravens never bowed to me, and Claren bows to a barrel."
      ]
     }
    ],
    "knows-tavern": [
     {
      "if": [
       "leaders-dead"
      ],
      "words": [
       "Is it over? Truly?"
      ]
     },
     {
      "words": [
       "You do not look like one of theirs. Good."
      ],
      "choices": [
       {
        "text": "Who holds the tavern?",
        "tell": [
         "clue-tavern"
        ],
        "says": [
         "Master Claren, a Breton, chief of the bandits. He took the Silver-Blood Inn the night the city fell and has not left the ale since.",
         "He is loud and he is drunk, but he is no fool with a blade."
        ]
       }
      ]
     }
    ],
    "knows-temple": [
     {
      "if": [
       "leaders-dead"
      ],
      "words": [
       "The temple can be washed. It has been washed before."
      ]
     },
     {
      "words": [
       "I served at the Temple of Dibella, fetching water. I do not go there now."
      ],
      "choices": [
       {
        "text": "What happened to the temple?",
        "tell": [
         "clue-temple"
        ],
        "says": [
         "Mother Hroldis took it. She said a house of beauty was the right place to start again. The priestesses were gone by morning.",
         "She keeps to the inner sanctum. Her witches keep to the door."
        ]
       }
      ]
     }
    ],
    "knows-house": [
     {
      "if": [
       "leaders-dead"
      ],
      "words": [
       "The house is quiet tonight. I had forgotten what that was like."
      ]
     },
     {
      "words": [
       "Keep away from the window."
      ],
      "choices": [
       {
        "text": "What is it you watch?",
        "tell": [
         "clue-house"
        ],
        "says": [
         "The Abandoned House. It was empty for years, and nobody would buy it. There is a shrine to Molag Bal under it. Everybody here knows that, and nobody says it.",
         "A Briarheart went in with necromancers behind him. At night the stone hums."
        ]
       }
      ]
     }
    ],
    "knows-mine": [
     {
      "if": [
       "leaders-dead"
      ],
      "words": [
       "Then they will let the rest of them out. Say they will."
      ]
     },
     {
      "words": [
       "I mixed potions for the mine, before. Now they send me lists, and I pretend not to know what the lists are for."
      ],
      "choices": [
       {
        "text": "What are they for?",
        "tell": [
         "clue-mine",
         "knows-ritual"
        ],
        "says": [
         "To keep a body alive with its chest open. Valthume the Hollow does the work, down in Cidhna Mine, where the prisoners are. One of the Briarhearts stands over her while she does it.",
         "They count the prisoners every night. The count gets smaller."
        ]
       }
      ]
     }
    ],
    "trading-house": [
     {
      "if": [
       "they-leave"
      ],
      "words": [
       "They say the Forsworn are going. I will believe it when the gate is empty."
      ]
     },
     {
      "words": [
       "We open the shop, we close the shop. Whoever holds the keep needs candles."
      ]
     }
    ],
    "endons": [
     {
      "if": [
       "they-leave"
      ],
      "words": [
       "Leaving? With their own feet? Then I will unlock the door tomorrow."
      ]
     },
     {
      "words": [
       "Please. We do as we are told, and we stay inside after dark. Do not bring trouble to this house."
      ]
     }
    ],
    "cure": [
     {
      "if": [
       "they-leave"
      ],
      "words": [
       "Is it true, they are going?"
      ]
     },
     {
      "words": [
       "I only sweep here. Ask the one at the counter."
      ]
     }
    ],
    "nepos": [
     {
      "if": [
       "they-leave"
      ],
      "words": [
       "The Forsworn are going, and we are to stay and serve the next ones. So it goes."
      ]
     },
     {
      "words": [
       "Nepos kept a good house. He kept it for the Forsworn, all those years, and we never knew.",
       "They are not all beasts. Some of them say please."
      ]
     }
    ],
    "talos": [
     {
      "if": [
       "leaders-dead"
      ],
      "words": [
       "Talos heard us. Two and a half years, and he heard us."
      ]
     },
     {
      "words": [
       "Hush. They do not come in here. Kneel with us or go, but do it quietly."
      ]
     }
    ],
    "army-whiterun": [
     {
      "words": [
       "The Army of the Kingdom of Skyrim has sent emissaries to Whiterun, Solitude and Windhelm. We receive reports that the Forsworn occupation of Markarth is growing, spreading to the lands around it.",
       "The Kingdom of Skyrim seeks champions of the province to help free Markarth once again!"
      ],
      "choices": [
       {
        "text": "How was Markarth taken?",
        "says": [
         "Markarth was not taken by a professional army. It was taken by a savage people who murder, pillage and torture for their own twisted beliefs.",
         "They control the gates, the keep, the stables and the mines. They have eyes on every road leading into the city."
        ]
       },
       {
        "text": "Will they stop at Markarth?",
        "says": [
         "There are rumors that they may move on Falkreath hold, or that they have infiltrated it already."
        ]
       },
       {
        "text": "What would you have us do?",
        "says": [
         "You want to reclaim Markarth? Then understand this: it will not be easy. Go in force, with no fewer than five.",
         "Go to Karthwasten first and meet with the mine boss, Suartez. He has gathered word of what the Forsworn do in Markarth, and of what they quarrel over."
        ]
       },
       {
        "text": "We will free Markarth.",
        "join": true,
        "tell": [
         "sworn"
        ],
        "says": [
         "If your character dies beyond the walls of Markarth, they are permanently gone. Go only if your party is strong enough to defeat an army.",
         "Find Suartez in Karthwasten. Your journal keeps the rest."
        ]
       }
      ]
     }
    ],
    "soldiers-whiterun": [
     {
      "words": [
       "Speak with the commander if you mean to go to Markarth. We have lost enough people to that road."
      ]
     }
    ],
    "army-solitude": [
     {
      "words": [
       "The Army of the Kingdom of Skyrim has sent emissaries to Whiterun, Solitude and Windhelm. We receive reports that the Forsworn occupation of Markarth is growing, spreading to the lands around it.",
       "The Kingdom of Skyrim seeks champions of the province to help free Markarth once again!"
      ],
      "choices": [
       {
        "text": "How was Markarth taken?",
        "says": [
         "Markarth was not taken by a professional army. It was taken by a savage people who murder, pillage and torture for their own twisted beliefs.",
         "They control the gates, the keep, the stables and the mines. They have eyes on every road leading into the city."
        ]
       },
       {
        "text": "Will they stop at Markarth?",
        "says": [
         "There are rumors that they may move on Falkreath hold, or that they have infiltrated it already."
        ]
       },
       {
        "text": "What would you have us do?",
        "says": [
         "You want to reclaim Markarth? Then understand this: it will not be easy. Go in force, with no fewer than five.",
         "Go to Karthwasten first and meet with the mine boss, Suartez. He has gathered word of what the Forsworn do in Markarth, and of what they quarrel over."
        ]
       },
       {
        "text": "We will free Markarth.",
        "join": true,
        "tell": [
         "sworn"
        ],
        "says": [
         "If your character dies beyond the walls of Markarth, they are permanently gone. Go only if your party is strong enough to defeat an army.",
         "Find Suartez in Karthwasten. Your journal keeps the rest."
        ]
       }
      ]
     }
    ],
    "soldiers-solitude": [
     {
      "words": [
       "Speak with the commander if you mean to go to Markarth. We have lost enough people to that road."
      ]
     }
    ],
    "army-windhelm": [
     {
      "words": [
       "The Army of the Kingdom of Skyrim has sent emissaries to Whiterun, Solitude and Windhelm. We receive reports that the Forsworn occupation of Markarth is growing, spreading to the lands around it.",
       "The Kingdom of Skyrim seeks champions of the province to help free Markarth once again!"
      ],
      "choices": [
       {
        "text": "How was Markarth taken?",
        "says": [
         "Markarth was not taken by a professional army. It was taken by a savage people who murder, pillage and torture for their own twisted beliefs.",
         "They control the gates, the keep, the stables and the mines. They have eyes on every road leading into the city."
        ]
       },
       {
        "text": "Will they stop at Markarth?",
        "says": [
         "There are rumors that they may move on Falkreath hold, or that they have infiltrated it already."
        ]
       },
       {
        "text": "What would you have us do?",
        "says": [
         "You want to reclaim Markarth? Then understand this: it will not be easy. Go in force, with no fewer than five.",
         "Go to Karthwasten first and meet with the mine boss, Suartez. He has gathered word of what the Forsworn do in Markarth, and of what they quarrel over."
        ]
       },
       {
        "text": "We will free Markarth.",
        "join": true,
        "tell": [
         "sworn"
        ],
        "says": [
         "If your character dies beyond the walls of Markarth, they are permanently gone. Go only if your party is strong enough to defeat an army.",
         "Find Suartez in Karthwasten. Your journal keeps the rest."
        ]
       }
      ]
     }
    ],
    "soldiers-windhelm": [
     {
      "words": [
       "Speak with the commander if you mean to go to Markarth. We have lost enough people to that road."
      ]
     }
    ]
   },
   "things": [
    {
     "name": "Forsworn supplies",
     "refs": [
      "61854:Skyrim.esm",
      "61853:Skyrim.esm",
      "61851:Skyrim.esm",
      "61850:Skyrim.esm",
      "6184f:Skyrim.esm",
      "6184e:Skyrim.esm"
     ],
     "rows": [
      {
       "not": [
        "cache-burned"
       ],
       "words": [
        "Pitch, dry wood and bundles of long arrows for the ballistas. One torch would do it."
       ],
       "choices": [
        {
         "text": "Set it on fire.",
         "tell": [
          "cache-burned"
         ],
         "says": [
          "It catches at once. Without these the ballistas have nothing left to loose."
         ]
        }
       ]
      }
     ],
     "pass": true
    },
    {
     "name": "The records of the ritual",
     "refs": [
      "e7e8c:Skyrim.esm"
     ],
     "rows": [
      {
       "not": [
        "records"
       ],
       "words": [
        "Papers, tied with hair. Names, dates, and what was taken from each of them."
       ],
       "choices": [
        {
         "text": "Take the records.",
         "tell": [
          "records",
          "knows-ritual"
         ],
         "says": [
          "It is all here: the prisoners, the Briarhearts, the shrine under the Abandoned House, and who gave the order."
         ]
        }
       ]
      }
     ],
     "pass": true
    },
    {
     "name": "The altar of Molag Bal",
     "refs": [
      "c7b73:Skyrim.esm"
     ],
     "rows": [
      {
       "not": [
        "second-dead"
       ],
       "words": [
        "The altar is warm, and something in the stone beats like a heart. The Briarheart who guards it will not leave you the time to break it."
       ]
      },
      {
       "if": [
        "second-dead"
       ],
       "not": [
        "shrine-broken"
       ],
       "words": [
        "Briars run from the altar into the rock, down toward the mine. They beat like a heart."
       ],
       "choices": [
        {
         "text": "Tear them out.",
         "tell": [
          "shrine-broken",
          "knows-ritual"
         ],
         "says": [
          "The stone goes cold under your hands. Whatever was bound here is bound no more."
         ]
        }
       ]
      },
      {
       "words": [
        "Torn briars, and cold stone."
       ]
      }
     ]
    }
   ],
   "news": {
    "way-known": "You know a way into Markarth that is not its gate: a slab under the brush, in the rocks behind the stables.",
    "ballistas-out": "The ballistas over the road have stopped.",
    "ballistas-off": "The ballistas over the road are broken.",
    "patrol-dead": "The patrol outside Markarth's walls is dead.",
    "alarm": "The Forsworn know somebody is in the city. More of them are coming down to the streets.",
    "foragers-gone": "The Forsworn foragers are slipping out of Markarth.",
    "mercs-gone": "Gathrik's mercenaries have walked out on him.",
    "outlaws-gone": "The Warrens have emptied.",
    "prisoners-freed": "The prisoners of Cidhna Mine are free.",
    "shrine-broken": "What was bound at the shrine is broken.",
    "ritual-stopped": "The ritual beneath Markarth is stopped.",
    "claren-dead": "Master Claren, chief of the bandits, is dead.",
    "hroldis-dead": "Mother Hroldis is dead.",
    "valthume-dead": "Valthume the Hollow is dead.",
    "rhorik-dead": "Rhorik Briar-Born is dead.",
    "second-dead": "The Briarheart of the Abandoned House is dead.",
    "third-dead": "The Briarheart of Cidhna Mine is dead.",
    "leaders-broken": "The occupation is coming apart. Maeric Blood-Reed may be ready to listen.",
    "maeric-dead": "Maeric Blood-Reed is dead.",
    "they-leave": "Word runs through Markarth: Maeric Blood-Reed's people are standing down.",
    "city-won": "Nobody who led the occupation is left to hold it. The safe in Markarth's treasury can be opened."
   },
   "ends": [
    {
     "on": "won",
     "if": [
      "settlement"
     ],
     "name": "The political settlement",
     "words": "Reachmen and Skyrim have made their peace in Markarth. The hagravens are dead, the names of those they took are written down, and Maeric Blood-Reed gives the keep to a new court with a place in it for his people.",
     "title": "Peacemaker of the Reach"
    },
    {
     "on": "won",
     "if": [
      "surrender",
      "ritual-stopped"
     ],
     "name": "The conditional surrender",
     "words": "The Forsworn have left Markarth on their own feet, and the hired blades with them. The ritual beneath the city is broken. Markarth is Skyrim's, and it needs a court.",
     "title": "Liberator of Markarth"
    },
    {
     "on": "won",
     "if": [
      "surrender"
     ],
     "name": "The surrender, and the cult survives",
     "words": "The Forsworn have left Markarth on their own feet. But what was begun beneath the city was never broken, and somebody carried it away with them. Markarth is Skyrim's, and it needs a court.",
     "title": "Liberator of Markarth"
    },
    {
     "on": "won",
     "if": [
      "ritual-stopped",
      "records"
     ],
     "name": "Total victory",
     "words": "Markarth is reclaimed for the Kingdom of Skyrim. Maeric Blood-Reed is dead, the ritual is broken, and its records are in your hands. The city needs a court.",
     "title": "Liberator of Markarth"
    },
    {
     "on": "won",
     "name": "Markarth reclaimed, and the cult survives",
     "words": "Markarth is reclaimed for the Kingdom of Skyrim. But the Briarheart cult was not rooted out, and those who serve it know the way back. The city needs a court.",
     "title": "Siegebreaker of Markarth"
    }
   ]
  },
  {
   "event": "falkreath-cleansing",
   "work": {
    "name": "The Cleansing of Falkreath",
    "place": "Falkreath",
    "from": "Two women who got out",
    "hand": [
     "taken"
    ],
    "goals": [
     {
      "text": "Find a hidden way into Falkreath. Somebody in the forest around it knows one.",
      "done": "way-known"
     },
     {
      "text": "Find people in the forest who will fight beside you.",
      "done": "helped"
     },
     {
      "text": "Defeat the three Draugr Overlords: on the road, in the graveyard and in the Jarl's Longhouse.",
      "done": "overlords-down"
     },
     {
      "text": "Answer the Vampire Master in the temple of Arkay.",
      "done": "master-settled"
     },
     {
      "text": "Look for Tansing in the Hall of the Dead, under the temple. If he is hiding, he is in the side room at the east end.",
      "done": "tansing-dead",
      "when": [
       "master-deal"
      ]
     },
     {
      "text": "Defeat Arch-necromancer Tansing in the Hall of the Dead.",
      "done": "tansing-dead"
     },
     {
      "text": "Find what makes Falkreath sick, in the Catacombs below the hall.",
      "done": "shrine-read"
     },
     {
      "text": "Defeat the Avatar of Peryite in the Catacombs.",
      "done": "avatar-dead"
     },
     {
      "text": "See five of the seven hiding places in Falkreath emptied, and the sick to the altar in the temple.",
      "done": "survivors-safe"
     },
     {
      "text": "Go back to the shrine of Peryite and break it.",
      "done": "shrine-broken",
      "when": [
       "bosses-down"
      ]
     },
     {
      "text": "Cleanse Falkreath at the altar in the temple of Arkay.",
      "done": "cleansed",
      "when": [
       "shrine-broken"
      ]
     },
     {
      "text": "Pick the lock of the chest in the temple.",
      "done": "won",
      "when": [
       "cleansed"
      ]
     }
    ]
   },
   "people": {
    "woman": [
     {
      "not": [
       "women-safe"
      ],
      "words": [
       "Help us! They followed us out of the graveyard!"
      ]
     },
     {
      "if": [
       "taken"
      ],
      "words": [
       "We are safe here for now. Go. And be careful what you touch in there."
      ],
      "choices": [
       {
        "text": "What happened in Falkreath?",
        "says": [
         "It has been quiet since the middle of Morning Star. People who moved to the Hold stopped writing home. Then the graves opened, as they did last summer.",
         "They beat the necromancer then, the one called Tansing. They never found him. There is a passage under the town, and he went down it. He has had half a year with the old dead under the forest."
        ]
       },
       {
        "text": "Is anybody still alive in there?",
        "says": [
         "Some. They hide where they can: the farm, the inn, the shops, the old Jarl's hall. The sick ones are locked in the jail, and somebody wants them kept alive. I do not know why.",
         "The sick have to be brought to the altar in the temple of Arkay before anybody lets them near another town."
        ]
       },
       {
        "text": "Who else is out here?",
        "says": [
         "I saw a hunter north of here, by the rocks. A soldier was crawling along the slope to the south, bleeding. And there is an old man with a hammer who will not leave, east of him."
        ]
       }
      ]
     },
     {
      "words": [
       "You stopped them. I thought that was the end of us.",
       "We are from Falkreath. We are the last who got out."
      ],
      "choices": [
       {
        "text": "What happened in Falkreath?",
        "says": [
         "It has been quiet since the middle of Morning Star. People who moved to the Hold stopped writing home. Then the graves opened, as they did last summer.",
         "They beat the necromancer then, the one called Tansing. They never found him. There is a passage under the town, and he went down it. He has had half a year with the old dead under the forest."
        ]
       },
       {
        "text": "Is anybody still alive in there?",
        "says": [
         "Some. They hide where they can: the farm, the inn, the shops, the old Jarl's hall. The sick ones are locked in the jail, and somebody wants them kept alive. I do not know why.",
         "The sick have to be brought to the altar in the temple of Arkay before anybody lets them near another town."
        ]
       },
       {
        "text": "We will take Falkreath back.",
        "rule": "party-fits",
        "join": true,
        "tell": [
         "taken"
        ],
        "says": [
         "Hear this first. Whoever dies in Falkreath rises with the rest of the dead, and when it is over there is nothing left to bury. Nobody comes back from it.",
         "Do not go in by the road. If they see you, more of them come up, and the necromancer hides. There are two old ways in. Somebody out here in the forest must know one.",
         "Your journal keeps the rest."
        ]
       },
       {
        "text": "We will take Falkreath back.",
        "rule": "party-unfit",
        "says": [
         "Not like this. It took soldiers two weeks the last time.",
         "Come back as three or more, and bring somebody who knows this work, a Vigilant of Stendarr or one of the Dawnguard. Anybody else sickens before they reach the first house."
        ]
       }
      ]
     }
    ],
    "sick-woman": [
     {
      "not": [
       "women-safe"
      ],
      "words": [
       "Do not let them touch you! Please, they are right behind us!"
      ]
     },
     {
      "words": [
       "It is only a cough. The cold, that is all.",
       "Do not look at me like that."
      ],
      "choices": [
       {
        "text": "That is no cold. Show us your arm.",
        "not": [
         "crypt-way"
        ],
        "rule": "kin",
        "tell": [
         "crypt-way"
        ],
        "says": [
         "...All right. Yes. It is what they have in there. It came from the Hall of the Dead, not from the graves.",
         "I carried food down for them, so I would be left alone. There is a hatch among the graves behind the temple. It goes down to the catacombs. Lift the ring and turn it. I am sorry."
        ]
       },
       {
        "text": "You should see a healer.",
        "says": [
         "And say what? Every town would shut its gate. Take back the temple, and I will come to the altar with the others."
        ]
       }
      ]
     }
    ],
    "hunter": [
     {
      "words": [
       "Quiet. There is a patrol beyond those trees, and they do not sleep.",
       "I have hunted these woods for thirty years. Now the wolves cough, and the deer are gone."
      ],
      "choices": [
       {
        "text": "Is there a way into the town that is not the road?",
        "not": [
         "forest-way"
        ],
        "tell": [
         "forest-way"
        ],
        "says": [
         "There is. The innkeeper's father brought his mead in without paying for it. There is a hatch southwest of the town, close to where those women ran, under the leaves. Pull the root beside it, not the ring.",
         "It comes up behind the bar of Dead Man's Drink."
        ]
       },
       {
        "text": "We could use your bow.",
        "if": [
         "taken"
        ],
        "tell": [
         "hunter-joined"
        ],
        "says": [
         "I would rather die shooting than coughing. I will be above the road, where I can see them come."
        ]
       }
      ]
     }
    ],
    "soldier": [
     {
      "words": [
       "Kingdom of Skyrim Army. What is left of it.",
       "They sent forty of us to look into it. I have been lying here since yesterday."
      ],
      "choices": [
       {
        "text": "Drink this.",
        "if": [
         "taken"
        ],
        "rule": "potion",
        "tell": [
         "soldier-healed"
        ],
        "says": [
         "Divines bless you. Give me a moment, and I will stand.",
         "I know where they come up when somebody raises the alarm. I will be on the road, at your side."
        ]
       },
       {
        "text": "We have nothing for that wound.",
        "rule": "no-potion",
        "says": [
         "Then find something that heals, and be quick. I am not going anywhere."
        ]
       },
       {
        "text": "What did you see in there?",
        "says": [
         "Three big ones in old armor give the orders in the streets: one on the road, one among the graves and one in the Longhouse.",
         "When one of ours cut down a big one last summer, the necromancer screamed as if we had cut him. They are how he stays strong. Kill them first."
        ]
       }
      ]
     }
    ],
    "vigilant": [
     {
      "words": [
       "I laid down the hammer eight years ago. Stendarr did not ask me whether I was finished.",
       "Kneel a moment, if you mean to go in there."
      ],
      "choices": [
       {
        "text": "Give us your blessing.",
        "rule": "blessing",
        "says": [
         "Stendarr's mercy on you. Whatever you carry is gone, and for a while nothing new will take hold. Come back when it wears off."
        ]
       },
       {
        "text": "What are we facing?",
        "says": [
         "Tansing raises the dead. He did not make this sickness. I have smelled it before, in a cellar in the Reach, and there was a shrine to Peryite in it.",
         "He thinks the Taskmaster serves him. Find the shrine. Break it, or this will only move to the next town."
        ]
       },
       {
        "text": "Fight beside us.",
        "if": [
         "taken"
        ],
        "tell": [
         "vigilant-joined"
        ],
        "says": [
         "One more time, then. I will meet you above the road."
        ]
       }
      ]
     }
    ],
    "farm": [
     {
      "not": [
       "east-open"
      ],
      "words": [
       "Hush! They are right outside. We cannot go while they walk the street."
      ]
     },
     {
      "words": [
       "It is quiet. Is it really quiet?"
      ],
      "choices": [
       {
        "text": "Run for the trees. The way out east is clear.",
        "tell": [
         "farm-safe"
        ],
        "says": [
         "We are going. Divines keep you.",
         "There is family in another Hold. We will not come back here."
        ]
       }
      ]
     }
    ],
    "inn": [
     {
      "not": [
       "inn-open"
      ],
      "words": [
       "Not now! They are at the tables. They sing to him at night."
      ]
     },
     {
      "words": [
       "I hid behind the barrels for nine days. They drank everything but the water."
      ],
      "choices": [
       {
        "text": "There is a hatch behind the bar. Go down it and do not stop.",
        "if": [
         "forest-way"
        ],
        "tell": [
         "inn-safe"
        ],
        "says": [
         "The old mead hatch? I thought that was a story.",
         "I am never pouring ale in this Hold again."
        ]
       },
       {
        "text": "The street is clear enough. Run for the trees.",
        "not": [
         "forest-way"
        ],
        "tell": [
         "inn-safe"
        ],
        "says": [
         "Clear enough. All right. All right.",
         "I am never pouring ale in this Hold again."
        ]
       }
      ]
     }
    ],
    "goods": [
     {
      "not": [
       "west-open"
      ],
      "words": [
       "Keep your distance. I have it. It is in my hands now.",
       "I would go to the temple, but not with those things in the street, and not with him sitting in it."
      ]
     },
     {
      "not": [
       "master-settled"
      ],
      "words": [
       "The street is quiet. But that vampire still sits in the temple, and I am in no state to argue with him."
      ]
     },
     {
      "words": [
       "The street is quiet. I think I can walk that far."
      ],
      "choices": [
       {
        "text": "Go to the altar in the temple of Arkay. We will meet you there.",
        "tell": [
         "goods-sent"
        ],
        "says": [
         "If I fall down, do not carry me. Do not touch me at all."
        ]
       }
      ]
     }
    ],
    "jail": [
     {
      "not": [
       "jail-open"
      ],
      "words": [
       "The guard has the key. Please, deal with the guard first."
      ]
     },
     {
      "if": [
       "alarm"
      ],
      "not": [
       "jail-quiet"
      ],
      "words": [
       "More of them came down when the alarm went up. We cannot walk past those."
      ]
     },
     {
      "not": [
       "master-settled"
      ],
      "words": [
       "They keep us fed. Do you understand? They want us well enough to walk to the next town.",
       "And that vampire has the temple. There is nowhere to go yet."
      ]
     },
     {
      "words": [
       "They keep us fed. Do you understand? They want us well enough to walk to the next town."
      ],
      "choices": [
       {
        "text": "Not to the next town. To the altar, in the temple of Arkay.",
        "tell": [
         "jail-sent"
        ],
        "says": [
         "We will wait there for you. We will not go any further like this."
        ]
       }
      ]
     }
    ],
    "woodcutter": [
     {
      "words": [
       "The jars are all broken. I looked. I can hold it shut, but not much longer."
      ],
      "choices": [
       {
        "text": "Drink this.",
        "rule": "potion",
        "tell": [
         "wounded-safe"
        ],
        "says": [
         "That is better. That is so much better.",
         "I can walk. There is family in another Hold. We will not come back here."
        ]
       },
       {
        "text": "Hold on. We will find something.",
        "rule": "no-potion",
        "says": [
         "A healing potion. Any of them will do."
        ]
       }
      ]
     }
    ],
    "armed": [
     {
      "words": [
       "Living people! I nearly put this axe in you.",
       "I have been counting them through the shutters. Give me somebody to stand with."
      ],
      "choices": [
       {
        "text": "Stand with us, then.",
        "tell": [
         "armed-joined"
        ],
        "says": [
         "I will hold the street by the Longhouse. They will not get behind you there."
        ]
       },
       {
        "text": "What have you seen?",
        "says": [
         "The big one in the Longhouse never leaves the hall, and it sits by the treasury. There are the robes in the inn. And vampires by the temple, who do not talk to the others at all.",
         "I do not think they are on the same side."
        ]
       }
      ]
     }
    ],
    "clerk": [
     {
      "not": [
       "east-open"
      ],
      "words": [
       "I kept the Jarl's books. I have them here. Somebody has to know who owned what.",
       "But I cannot go out while they walk the street."
      ]
     },
     {
      "words": [
       "The names of everybody who lived here are in these books. Somebody has to bring them out."
      ],
      "choices": [
       {
        "text": "The street is clear. Take the books and go.",
        "tell": [
         "clerk-safe"
        ],
        "says": [
         "I will keep them for whoever sits in the Longhouse next.",
         "I will be in Whiterun, if a new court wants a clerk."
        ]
       }
      ]
     }
    ],
    "temple-goods": [
     {
      "words": [
       "The altar. Please, do it soon."
      ]
     }
    ],
    "temple-jail": [
     {
      "words": [
       "The altar. Please, do it soon."
      ]
     }
    ],
    "temple-master": [
     {
      "words": [
       "Three hearts beating, at least. How brave. Or has nobody told you what happens to people here?",
       "I took this town for its people, and that corpse-raiser let a Daedra spoil them. The blood here is poison. Mine are sick of it, and so am I.",
       "Say what you came to say."
      ],
      "choices": [
       {
        "text": "What do you know of Tansing?",
        "says": [
         "He thinks he has an ally. He has an owner. When the living here have carried that plague to every hold in Skyrim, he will be thrown on the heap with the rest.",
         "He draws on the three overlords he raised. While they stand, you will not enjoy meeting him. And below the hall, in the catacombs, is the thing that truly rules here."
        ]
       },
       {
        "text": "Tell us where he is. What do you want for it?",
        "not": [
         "tansing-dead"
        ],
        "tell": [
         "master-deal"
        ],
        "says": [
         "A sensible one. Then listen.",
         "Under this floor, in the Hall of the Dead, is where he works. When somebody is seen in the town he goes to ground: the side room, at the east end, behind the last of the shelves. Look there.",
         "I have sent mine away. Now give me what I asked for. A good death, on my feet, and one of you with the courage to stand in front of me."
        ]
       },
       {
        "text": "Tansing is dead. What is left for you here?",
        "if": [
         "tansing-dead"
        ],
        "tell": [
         "master-deal"
        ],
        "says": [
         "Nothing. Seven hundred years, and it ends in a town that smells of sick dogs.",
         "I have sent mine away. On my feet, then. Do it well."
        ]
       },
       {
        "text": "Come with me to Castle Volkihar.",
        "rule": "volkihar",
        "tell": [
         "master-recruited"
        ],
        "begins": "volkihar-guest",
        "says": [
         "Volkihar. I had wondered whether that name was still worth something.",
         "Clean blood, and no necromancers. Very well. The temple is yours."
        ]
       },
       {
        "text": "Die, then.",
        "tell": [
         "master-fights"
        ],
        "says": [
         "They all say that first."
        ]
       }
      ]
     }
    ]
   },
   "things": [
    {
     "name": "Shrine of Peryite",
     "refs": [
      "peryite-shrine"
     ],
     "rows": [
      {
       "if": [
        "shrine-broken"
       ],
       "words": [
        "The pillar is split down the middle. Whatever was in it is gone."
       ]
      },
      {
       "not": [
        "bosses-down",
        "shrine-read"
       ],
       "words": [
        "A paper is pinned to the stone with a bone needle. It is not signed.",
        "\"The dead are yours to command, Necromancer. The living are mine to claim. Do not kill them all. Let them carry the blessing beyond Falkreath.\"",
        "The stone sweats, and it will not break. Its servants above and below still feed it: the three overlords, Tansing, and the thing that stands in front of it."
       ],
       "choices": [
        {
         "text": "Remember the words.",
         "tell": [
          "shrine-read"
         ]
        }
       ]
      },
      {
       "not": [
        "bosses-down"
       ],
       "words": [
        "A paper is pinned to the stone with a bone needle. It is not signed.",
        "\"The dead are yours to command, Necromancer. The living are mine to claim. Do not kill them all. Let them carry the blessing beyond Falkreath.\"",
        "The stone sweats, and it will not break. Its servants above and below still feed it: the three overlords, Tansing, and the thing that stands in front of it."
       ]
      },
      {
       "words": [
        "A paper is pinned to the stone with a bone needle. It is not signed.",
        "\"The dead are yours to command, Necromancer. The living are mine to claim. Do not kill them all. Let them carry the blessing beyond Falkreath.\"",
        "Something speaks, and it is not a voice: \"You cleared my hall of its servants. Serve in their place. I will make you what Tansing only wished to be, and the town is yours to rule.\""
       ],
       "choices": [
        {
         "text": "Break the shrine.",
         "tell": [
          "shrine-broken",
          "shrine-read"
         ],
         "says": [
          "It cracks from the top to the foot, and the smell goes out of the air.",
          "Now the altar of Arkay can do the rest."
         ]
        },
        {
         "text": "Listen to the offer.",
         "rule": "offer-ask",
         "says": [
          "You would be a Lich, and Falkreath would stay fallen, with you on its throne. Your party may stay with you. Skyrim will call you its enemy.",
          "Healing and everything holy would burn you. It lasts until somebody kills you.",
          "You have asked. Staff have to say yes too. Come back to the stone when they have answered."
         ]
        },
        {
         "text": "Is the offer still open?",
         "rule": "offer-wait",
         "says": [
          "The stone hums. It has not answered yet."
         ]
        },
        {
         "text": "Take the offer, and rule Falkreath as a Lich. This ends the cleansing for everybody.",
         "rule": "offer-take",
         "tell": [
          "crowned"
         ]
        },
        {
         "text": "What about the offer?",
         "rule": "offer-taken",
         "says": [
          "It is not made to you. It has somebody else in mind."
         ]
        }
       ]
      }
     ]
    },
    {
     "name": "Altar of Arkay",
     "refs": [
      "7185b:Skyrim.esm"
     ],
     "rows": [
      {
       "if": [
        "master-settled"
       ],
       "not": [
        "cleansed"
       ],
       "words": [
        "The altar of Arkay is cold, but it is whole. It feels as if it is waiting."
       ],
       "choices": [
        {
         "text": "Ask Arkay's blessing.",
         "rule": "blessing",
         "says": [
          "Warmth runs through your hands. Whatever you carried is gone, and it stays away for a while."
         ]
        },
        {
         "text": "Bring the sick trader to the altar.",
         "if": [
          "goods-sent"
         ],
         "not": [
          "goods-cured"
         ],
         "tell": [
          "goods-cured"
         ],
         "says": [
          "The trader's breath comes easier, and then easy.",
          "\"I owe you a shop. There is a cousin in Riverwood who will take me in.\""
         ]
        },
        {
         "text": "Bring the sick prisoners to the altar.",
         "if": [
          "jail-sent"
         ],
         "not": [
          "jail-cured"
         ],
         "tell": [
          "jail-cured"
         ],
         "says": [
          "One after the other they stop shaking.",
          "\"We are going north, both of us. As far from here as the road goes.\""
         ]
        },
        {
         "text": "Cleanse Falkreath.",
         "if": [
          "shrine-broken"
         ],
         "tell": [
          "cleansed"
         ],
         "says": [
          "The bell above you rings, and nobody is holding the rope.",
          "Outside, what still walked the streets lies down. The sickness lifts off the town like fog.",
          "In the corner of the temple a lock clicks. Something was kept there for whoever would do this."
         ]
        }
       ]
      }
     ],
     "pass": true
    }
   ],
   "news": {
    "forest-way": "You know a way into Falkreath: a hatch in the forest southwest of the town, which comes up in the inn.",
    "crypt-way": "You know a way into Falkreath: a hatch among the graves behind the temple, which goes down to the Catacombs.",
    "alarm": "Falkreath has seen you. More of the dead are coming up, and Tansing has gone to ground.",
    "road-dead": "The overlord on the road has fallen. Somewhere below, somebody screams.",
    "grave-dead": "The overlord in the graveyard has fallen. Somewhere below, somebody screams.",
    "longhouse-dead": "The overlord in the Longhouse has fallen. Its treasury can be opened.",
    "overlords-down": "The three overlords are down, and Tansing is as weak as he will be.",
    "tansing-dead": "Arch-necromancer Tansing is dead.",
    "avatar-dead": "The Avatar of Peryite is gone from the Catacombs.",
    "bosses-down": "Nobody is left to feed the shrine of Peryite.",
    "master-deal": "The Vampire Master has sent his own away, and waits for one of you.",
    "master-dead": "The Vampire Master is dead, and the temple of Arkay is open.",
    "master-recruited": "The Vampire Master has left for Castle Volkihar, and the temple of Arkay is open.",
    "survivors-safe": "Most of those who still lived in Falkreath are out of it.",
    "shrine-broken": "The shrine of Peryite is broken.",
    "cleansed": "The dead of Falkreath lie down. The sickness is gone from the town.",
    "crowned": "Somebody has taken Peryite's offer."
   },
   "ends": [
    {
     "on": "won",
     "if": [
      "survivors-safe"
     ],
     "name": "Falkreath reclaimed",
     "words": "Tansing is dead, the shrine is broken, and the graves of Falkreath are quiet. Those who lived through it are safe in other Holds, and they will say who got them out. The Longhouse stands empty and needs a court.",
     "title": "Champion of Falkreath"
    },
    {
     "on": "won",
     "name": "Falkreath reclaimed, and few to tell of it",
     "words": "Tansing is dead, the shrine is broken, and the graves of Falkreath are quiet. Few who lived there got out. The Longhouse stands empty and needs a court.",
     "title": "Cleanser of Falkreath"
    },
    {
     "on": "crowned",
     "name": "The Lich-King of Falkreath",
     "words": "One of you took what Peryite offered. Falkreath has a king again, and he does not breathe. Those who will not serve him had better be gone. The Kingdom of Skyrim calls him its enemy.",
     "begins": "falkreath-lich-king"
    }
   ]
  },
  {
   "event": "falkreath-lich-king",
   "work": {
    "name": "The Lich-King of Falkreath",
    "place": "Falkreath",
    "from": "A woman who got out",
    "hand": [
     "taken"
    ],
    "goals": [
     {
      "text": "Kill the Lich who rules Falkreath.",
      "done": "lich-beaten"
     }
    ]
   },
   "people": {
    "witness": [
     {
      "if": [
       "taken"
      ],
      "words": [
       "Somebody has to end it. I will wait here for the news."
      ]
     },
     {
      "words": [
       "We had it back. We nearly had it back. And then one of them took the offer.",
       "A Lich sits in the Longhouse now, and the dead walk the streets again."
      ],
      "choices": [
       {
        "text": "We will end it.",
        "rule": "party-fits",
        "join": true,
        "tell": [
         "taken"
        ],
        "says": [
         "Then hear it from me. The Lich was a person, and is one still, under all that. Kill the Lich and it is over: the dead lie down, and the town is free.",
         "Bring what is holy. Healing hurts it too."
        ]
       },
       {
        "text": "We will end it.",
        "rule": "party-unfit",
        "says": [
         "Come back as three or more, with a Vigilant of Stendarr or one of the Dawnguard among you. The sickness is still in there."
        ]
       }
      ]
     }
    ]
   },
   "news": {
    "lich-beaten": "The Lich-King of Falkreath has fallen."
   },
   "ends": [
    {
     "on": "lich-beaten",
     "name": "Falkreath free of its Lich",
     "words": "The Lich-King has fallen, and what he commanded has lain down with him. Falkreath is free. The Longhouse stands empty and needs a court.",
     "title": "Lichslayer of Falkreath"
    }
   ]
  },
  {
   "event": "volkihar-guest",
   "people": {
    "master-guest": [
     {
      "words": [
       "The hall is drafty, and the company is old. I have known worse.",
       "I hear Falkreath changed hands again. It is no concern of mine now."
      ]
     }
    ]
   }
  }
 ]
},
"furniture.json":{
  "_about": [
    "Placeable furniture in a held building (#2679, the full list #9255). Staff data: every number here is meant to be changed.",
    "limits.perBuilding is how many pieces one building takes; limits.buildings gives one building (its interior cell desc) another cap.",
    "limits.reach is how far in front of you a piece is set, limits.pickReach how near a piece must be to move or pick it up, in units.",
    "limits.carryMs is how long a piece stays in your hands after Move before it is let go where it stands.",
    "limits.turnStep is the degrees one press of Turn turns a piece.",
    "limits.smithReach is how near a Smith must stand while a crafting station is made, in units. A maker who is a Smith counts.",
    "limits.types says which kinds of base may be placed. A row whose type is off is not in the game at all.",
    "categories: bench is where its pieces are made (woodworking, loom or forge), maker the half of a profession whose work they are, rank the rank they ask, kind what the panel calls them, inputs what one takes, by size where a category has sizes. smith: true asks for a Smith near.",
    "pieces: item and recipe are the MISC and COBJ form ids in Thornswood-Content.esp (scripts/mods/content_records/furniture.py writes them). A new row's ids are its editor ids' own: python3 scripts/mods/content_ids.py <editor id> prints one.",
    "base is the record the piece stands as, and a look is offered once. A game chest holds loot and fills up again, so a container has own: true: it stands as a record of ours, an empty copy of like that never refills.",
    "size picks the inputs in a category that has sizes. inputs, maker and kind on a row win over its category's. mid is half the height, where a hand on the piece is aimed.",
    "decorationOnly: true is a station nobody can work at. road: true lets a piece also be laid out of doors outside the towns, its owner's until they pick it up or its saved lifetime expires."
  ],
  "limits": {
    "perBuilding": 40,
    "buildings": {},
    "reach": 120,
    "pickReach": 400,
    "carryMs": 60000,
    "turnStep": 45,
    "types": {
      "FURN": true,
      "CONT": true,
      "STAT": true
    },
    "smithReach": 600
  },
  "categories": {
    "Seating": {"bench": "woodworking", "maker": "Woodwright", "rank": "novice", "kind": "Functional", "inputs": [["6f993:Skyrim.esm", 4], ["800e4:Skyrim.esm", 2]]},
    "Tables and desks": {"bench": "woodworking", "maker": "Woodwright", "rank": "novice", "kind": "Decoration", "inputs": [["6f993:Skyrim.esm", 6], ["5ace4:Skyrim.esm", 2]]},
    "Shelves and cupboards": {"bench": "woodworking", "maker": "Woodwright", "rank": "novice", "kind": "Decoration", "inputs": [["6f993:Skyrim.esm", 8], ["5ace4:Skyrim.esm", 2]]},
    "Beds": {"bench": "woodworking", "maker": "Woodwright", "rank": "novice", "kind": "Functional", "inputs": [["6f993:Skyrim.esm", 10], ["db5d2:Skyrim.esm", 4], ["800e4:Skyrim.esm", 6]]},
    "Chests and containers": {"bench": "woodworking", "maker": "Woodwright", "rank": "novice", "kind": "Storage", "inputs": [["6f993:Skyrim.esm", 8], ["5ace4:Skyrim.esm", 3], ["800e4:Skyrim.esm", 2]]},
    "Small odds and ends": {"bench": "woodworking", "maker": "Woodwright", "rank": "novice", "kind": "Decoration", "inputs": [["6f993:Skyrim.esm", 2], ["5ace4:Skyrim.esm", 1]]},
    "Rugs": {"bench": "loom", "maker": "Liverywright", "rank": "novice", "kind": "Decoration", "inputs": [["db5d2:Skyrim.esm", 4], ["800e4:Skyrim.esm", 2]]},
    "Curtains and banners": {"bench": "loom", "maker": "Liverywright", "rank": "novice", "kind": "Decoration", "inputs": [["db5d2:Skyrim.esm", 4], ["800e4:Skyrim.esm", 2]]},
    "Bedrolls": {"bench": "loom", "maker": "Liverywright", "rank": "novice", "kind": "Functional", "inputs": [["db5d2:Skyrim.esm", 4], ["800e4:Skyrim.esm", 2]]},
    "Lights": {"bench": "forge", "maker": "Platewright", "rank": "novice", "kind": "Decoration", "inputs": {"small": [["5ace4:Skyrim.esm", 2]], "large": [["5ace4:Skyrim.esm", 6]]}},
    "Metal pieces": {"bench": "forge", "maker": "Platewright", "rank": "novice", "kind": "Decoration", "inputs": {"small": [["5ace4:Skyrim.esm", 2]], "large": [["5ace4:Skyrim.esm", 6]]}},
    "Stone and pillars": {"bench": "forge", "maker": "Platewright", "rank": "novice", "kind": "Decoration", "inputs": {"small": [["71cf3:Skyrim.esm", 8]], "large": [["71cf3:Skyrim.esm", 50]]}},
    "Statues and shrines": {"bench": "forge", "maker": "Platewright", "rank": "novice", "kind": "Decoration", "inputs": {"small": [["71cf3:Skyrim.esm", 25], ["5ace4:Skyrim.esm", 4]], "medium": [["71cf3:Skyrim.esm", 50], ["5ace4:Skyrim.esm", 10]], "large": [["71cf3:Skyrim.esm", 100], ["5ace4:Skyrim.esm", 10]]}},
    "Large odds and ends": {"bench": "forge", "maker": "Platewright", "rank": "novice", "kind": "Decoration", "inputs": [["71cf3:Skyrim.esm", 50], ["6f993:Skyrim.esm", 12], ["5ace4:Skyrim.esm", 4]]},
    "Crafting stations": {"bench": "forge", "maker": "Platewright", "rank": "master", "kind": "Functional", "smith": true}
  },
  "pieces": [
    {"key": "stool", "item": "16000", "recipe": "16080", "edid": "ThornswoodFurnitureStool", "name": "Bar Stool", "base": "74ec6:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 57},
    {"key": "chair", "item": "16001", "recipe": "16081", "edid": "ThornswoodFurnitureChair", "name": "Wooden Chair", "base": "2ec1c:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "bench", "item": "16002", "recipe": "16082", "edid": "ThornswoodFurnitureBench", "name": "Wooden Bench", "base": "2e6cf:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "finechair", "item": "16003", "recipe": "16083", "edid": "ThornswoodFurnitureFineChair", "name": "Fine Chair", "base": "6b691:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "finebench", "item": "16004", "recipe": "16084", "edid": "ThornswoodFurnitureFineBench", "name": "Fine Bench", "base": "6b57b:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 48},
    {"key": "lowbackedchair", "item": "6b234a", "recipe": "c2b33e", "edid": "ThornswoodFurnitureLowBackedChair", "name": "Low-Backed Chair", "base": "b9c04:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "finearmchair", "item": "c60193", "recipe": "c8afbb", "edid": "ThornswoodFurnitureFineArmchair", "name": "Fine Armchair", "base": "c8db9:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "upholsteredfinebench", "item": "b33c95", "recipe": "6732be", "edid": "ThornswoodFurnitureUpholsteredFineBench", "name": "Upholstered Fine Bench", "base": "c2a00:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 54},
    {"key": "shortupholsteredbench", "item": "b5c500", "recipe": "c7e1ca", "edid": "ThornswoodFurnitureShortUpholsteredBench", "name": "Short Upholstered Bench", "base": "c2a03:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 54},
    {"key": "plainfinebench", "item": "c5c92d", "recipe": "b2ab8c", "edid": "ThornswoodFurniturePlainFineBench", "name": "Plain Fine Bench", "base": "c2a02:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "finediningbench", "item": "8db621", "recipe": "80d8f6", "edid": "ThornswoodFurnitureFineDiningBench", "name": "Fine Dining Bench", "base": "c84a4:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 48},
    {"key": "upperchair", "item": "a4bd4a", "recipe": "cc1e6c", "edid": "ThornswoodFurnitureUpperChair", "name": "Upper Chair", "base": "21375:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "upperbench", "item": "a1f54b", "recipe": "a160f4", "edid": "ThornswoodFurnitureUpperBench", "name": "Upper Bench", "base": "21374:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "shortupperbench", "item": "c9b75b", "recipe": "be09a1", "edid": "ThornswoodFurnitureShortUpperBench", "name": "Short Upper Bench", "base": "77078:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "upperfootstoolbench", "item": "a612f6", "recipe": "98f99a", "edid": "ThornswoodFurnitureUpperFootstoolBench", "name": "Upper Footstool Bench", "base": "1018e1:Skyrim.esm", "type": "STAT", "category": "Seating", "value": 26, "weight": 8, "mid": 25},
    {"key": "orcishchair", "item": "a6adae", "recipe": "8fc7d9", "edid": "ThornswoodFurnitureOrcishChair", "name": "Orcish Chair", "base": "42b7f:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "farmhousebench", "item": "6ba8ab", "recipe": "bc54e3", "edid": "ThornswoodFurnitureFarmhouseBench", "name": "Farmhouse Bench", "base": "a4ad6:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "highmoonchair", "item": "94729b", "recipe": "b5627e", "edid": "ThornswoodFurnitureHighmoonChair", "name": "Highmoon Chair", "base": "102733:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "highmoonbench", "item": "c44605", "recipe": "948cce", "edid": "ThornswoodFurnitureHighmoonBench", "name": "Highmoon Bench", "base": "2fcbb:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "plankchair", "item": "c6d05c", "recipe": "a58ada", "edid": "ThornswoodFurniturePlankChair", "name": "Plank Chair", "base": "36340:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "darkelfchair", "item": "b6ba33", "recipe": "d6f43e", "edid": "ThornswoodFurnitureDarkElfChair", "name": "Dark Elf Chair", "base": "2174b:Dragonborn.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "darkelfbench", "item": "822109", "recipe": "a312d1", "edid": "ThornswoodFurnitureDarkElfBench", "name": "Dark Elf Bench", "base": "2174a:Dragonborn.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8},
    {"key": "dwarvenchair", "item": "6ee7bb", "recipe": "74a975", "edid": "ThornswoodFurnitureDwarvenChair", "name": "Dwarven Chair", "base": "63df0:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "dwarvenarmchair", "item": "6c7cea", "recipe": "99eede", "edid": "ThornswoodFurnitureDwarvenArmchair", "name": "Dwarven Armchair", "base": "66024:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "dwarvenbench", "item": "c7ee4d", "recipe": "cf015a", "edid": "ThornswoodFurnitureDwarvenBench", "name": "Dwarven Bench", "base": "66015:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "highdwarvenbench", "item": "6f982b", "recipe": "9643ef", "edid": "ThornswoodFurnitureHighDwarvenBench", "name": "High Dwarven Bench", "base": "1ee50:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 44},
    {"key": "shorthighdwarvenbench", "item": "9cdc5c", "recipe": "bfca11", "edid": "ThornswoodFurnitureShortHighDwarvenBench", "name": "Short High Dwarven Bench", "base": "1edf6:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 44},
    {"key": "highdwarvenchair", "item": "63a7c4", "recipe": "c8e429", "edid": "ThornswoodFurnitureHighDwarvenChair", "name": "High Dwarven Chair", "base": "1edf7:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 44},
    {"key": "highdwarvenarmchair", "item": "9a52af", "recipe": "b275bb", "edid": "ThornswoodFurnitureHighDwarvenArmchair", "name": "High Dwarven Armchair", "base": "1ee09:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 44},
    {"key": "nordicstonebench", "item": "61713a", "recipe": "c4ec26", "edid": "ThornswoodFurnitureNordicStoneBench", "name": "Nordic Stone Bench", "base": "289d8:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 49},
    {"key": "carvedstonebench", "item": "9c2340", "recipe": "6e4ca4", "edid": "ThornswoodFurnitureCarvedStoneBench", "name": "Carved Stone Bench", "base": "10c7c:Dawnguard.esm", "type": "STAT", "category": "Seating", "value": 26, "weight": 8},
    {"key": "nordicstonechair", "item": "d19a46", "recipe": "bc8b95", "edid": "ThornswoodFurnitureNordicStoneChair", "name": "Nordic Stone Chair", "base": "267d5:Skyrim.esm", "type": "STAT", "category": "Seating", "value": 26, "weight": 8, "mid": 70},
    {"key": "markarththrone", "item": "b6d13f", "recipe": "8a62bb", "edid": "ThornswoodFurnitureMarkarthThrone", "name": "Markarth Throne", "base": "1075fe:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 76},
    {"key": "dawnstarthrone", "item": "857978", "recipe": "abfe71", "edid": "ThornswoodFurnitureDawnstarThrone", "name": "Dawnstar Throne", "base": "107354:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 58},
    {"key": "falkreaththrone", "item": "850577", "recipe": "8188b8", "edid": "ThornswoodFurnitureFalkreathThrone", "name": "Falkreath Throne", "base": "107352:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 58},
    {"key": "riftenthrone", "item": "ce1208", "recipe": "c8fc5f", "edid": "ThornswoodFurnitureRiftenThrone", "name": "Riften Throne", "base": "107355:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 58},
    {"key": "winterholdthrone", "item": "814764", "recipe": "788026", "edid": "ThornswoodFurnitureWinterholdThrone", "name": "Winterhold Throne", "base": "107353:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 58},
    {"key": "windhelmthrone", "item": "c0780a", "recipe": "d454fd", "edid": "ThornswoodFurnitureWindhelmThrone", "name": "Windhelm Throne", "base": "10f636:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 128},
    {"key": "hallofvalorthrone", "item": "a1dec6", "recipe": "d285e6", "edid": "ThornswoodFurnitureHallOfValorThrone", "name": "Hall of Valor Throne", "base": "5e511:Skyrim.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 60},
    {"key": "vampirethrone", "item": "aa6257", "recipe": "9cdaea", "edid": "ThornswoodFurnitureVampireThrone", "name": "Vampire Throne", "base": "19a7d:Dawnguard.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 71},
    {"key": "darkelfthrone", "item": "741ff9", "recipe": "65fbfd", "edid": "ThornswoodFurnitureDarkElfThrone", "name": "Dark Elf Throne", "base": "2b086:Dragonborn.esm", "type": "FURN", "category": "Seating", "value": 26, "weight": 8, "mid": 71},
    {"key": "rieklingthrone", "item": "839cbc", "recipe": "890cbe", "edid": "ThornswoodFurnitureRieklingThrone", "name": "Riekling Throne", "base": "2b243:Dragonborn.esm", "type": "STAT", "category": "Seating", "value": 26, "weight": 8, "mid": 88},
    {"key": "brokennordicbench1", "item": "6e1314", "recipe": "b0e7cc", "edid": "ThornswoodFurnitureBrokenNordicBench1", "name": "Broken Nordic Bench 1", "base": "3f7ec:Skyrim.esm", "type": "STAT", "category": "Seating", "value": 26, "weight": 8},
    {"key": "brokennordicbench2", "item": "6aaed1", "recipe": "b263ba", "edid": "ThornswoodFurnitureBrokenNordicBench2", "name": "Broken Nordic Bench 2", "base": "3f7ee:Skyrim.esm", "type": "STAT", "category": "Seating", "value": 26, "weight": 8},
    {"key": "brokennordicbench3", "item": "61aed5", "recipe": "a5756b", "edid": "ThornswoodFurnitureBrokenNordicBench3", "name": "Broken Nordic Bench 3", "base": "3f7f0:Skyrim.esm", "type": "STAT", "category": "Seating", "value": 26, "weight": 8},
    {"key": "brokennordicbench4", "item": "65cafc", "recipe": "6fd0cb", "edid": "ThornswoodFurnitureBrokenNordicBench4", "name": "Broken Nordic Bench 4", "base": "3f7f2:Skyrim.esm", "type": "STAT", "category": "Seating", "value": 26, "weight": 8},
    {"key": "roundtable", "item": "16040", "recipe": "160c0", "edid": "ThornswoodFurnitureRoundTable", "name": "Round Table", "base": "2ec1f:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 31},
    {"key": "squaretable", "item": "16041", "recipe": "160c1", "edid": "ThornswoodFurnitureSquareTable", "name": "Square Table", "base": "2f239:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "fineroundtable", "item": "16043", "recipe": "160c3", "edid": "ThornswoodFurnitureFineRoundTable", "name": "Fine Round Table", "base": "c29de:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "commontable", "item": "671db1", "recipe": "ce8f2f", "edid": "ThornswoodFurnitureCommonTable", "name": "Common Table", "base": "24cb9:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "smallcommontable", "item": "a5edc0", "recipe": "aa2500", "edid": "ThornswoodFurnitureSmallCommonTable", "name": "Small Common Table", "base": "e2604:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "lowcommontable", "item": "b13959", "recipe": "a911c3", "edid": "ThornswoodFurnitureLowCommonTable", "name": "Low Common Table", "base": "e25db:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20},
    {"key": "smalllowcommontable", "item": "8405d9", "recipe": "b3caf4", "edid": "ThornswoodFurnitureSmallLowCommonTable", "name": "Small Low Common Table", "base": "e25dc:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20},
    {"key": "narrowcommontable", "item": "6071e4", "recipe": "933c6b", "edid": "ThornswoodFurnitureNarrowCommonTable", "name": "Narrow Common Table", "base": "ce783:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "commontablewithabench", "item": "a66d22", "recipe": "6617d2", "edid": "ThornswoodFurnitureCommonTableWithABench", "name": "Common Table with a Bench", "base": "b0105:Skyrim.esm", "type": "FURN", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 49},
    {"key": "commontablewithtwobenches", "item": "bc274d", "recipe": "82efa3", "edid": "ThornswoodFurnitureCommonTableWithTwoBenches", "name": "Common Table with Two Benches", "base": "b0104:Skyrim.esm", "type": "FURN", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 49},
    {"key": "shopcounter", "item": "dab209", "recipe": "ba5dbd", "edid": "ThornswoodFurnitureShopCounter", "name": "Shop Counter", "base": "101e97:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "shopcountercorner", "item": "d58138", "recipe": "bbf600", "edid": "ThornswoodFurnitureShopCounterCorner", "name": "Shop Counter Corner", "base": "101e6f:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 31},
    {"key": "shopcountercornerwitharack", "item": "6165f5", "recipe": "6f21b8", "edid": "ThornswoodFurnitureShopCounterCornerWithARack", "name": "Shop Counter Corner with a Rack", "base": "101e8e:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 77},
    {"key": "shopcounterwitharack", "item": "c8af6d", "recipe": "cf0aa5", "edid": "ThornswoodFurnitureShopCounterWithARack", "name": "Shop Counter with a Rack", "base": "101e9f:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 77},
    {"key": "taverncounter", "item": "6a67fa", "recipe": "b0de53", "edid": "ThornswoodFurnitureTavernCounter", "name": "Tavern Counter", "base": "28b10:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 38},
    {"key": "taverncounterleftend", "item": "b6f4f5", "recipe": "abd6e9", "edid": "ThornswoodFurnitureTavernCounterLeftEnd", "name": "Tavern Counter Left End", "base": "28b0e:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 38},
    {"key": "taverncounterrightend", "item": "9f5e71", "recipe": "6526ec", "edid": "ThornswoodFurnitureTavernCounterRightEnd", "name": "Tavern Counter Right End", "base": "28b0f:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 38},
    {"key": "taverncounterinnercorner", "item": "bd4a41", "recipe": "9e875d", "edid": "ThornswoodFurnitureTavernCounterInnerCorner", "name": "Tavern Counter Inner Corner", "base": "28b14:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 38},
    {"key": "taverncounteroutercorner", "item": "761086", "recipe": "7ff435", "edid": "ThornswoodFurnitureTavernCounterOuterCorner", "name": "Tavern Counter Outer Corner", "base": "28b16:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 38},
    {"key": "farmhousetable", "item": "644e7d", "recipe": "7ff4c2", "edid": "ThornswoodFurnitureFarmhouseTable", "name": "Farmhouse Table", "base": "c234d:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "farmhousetablewithabench", "item": "769d31", "recipe": "c110ea", "edid": "ThornswoodFurnitureFarmhouseTableWithABench", "name": "Farmhouse Table with a Bench", "base": "a4abb:Skyrim.esm", "type": "FURN", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 49},
    {"key": "farmhousetablewithtwobenches", "item": "c467dc", "recipe": "93cc6b", "edid": "ThornswoodFurnitureFarmhouseTableWithTwoBenches", "name": "Farmhouse Table with Two Benches", "base": "a4aba:Skyrim.esm", "type": "FURN", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 49},
    {"key": "snowyfarmhousetable", "item": "9648b8", "recipe": "74379d", "edid": "ThornswoodFurnitureSnowyFarmhouseTable", "name": "Snowy Farmhouse Table", "base": "9b769:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "commonendtable", "item": "72b7ba", "recipe": "d78789", "edid": "ThornswoodFurnitureCommonEndTable", "name": "Common End Table", "base": "b8cf83:Thornswood-Content.esp", "type": "CONT", "category": "Tables and desks", "own": true, "like": "24ca6:Skyrim.esm", "kind": "Storage", "value": 44, "weight": 20, "mid": 31},
    {"key": "finewritingtable", "item": "943136", "recipe": "96a9c0", "edid": "ThornswoodFurnitureFineWritingTable", "name": "Fine Writing Table", "base": "d70ec:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "longfinewritingtable", "item": "c64cba", "recipe": "62a7fa", "edid": "ThornswoodFurnitureLongFineWritingTable", "name": "Long Fine Writing Table", "base": "d70ed:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "longfinetable", "item": "8b4a5d", "recipe": "a7f130", "edid": "ThornswoodFurnitureLongFineTable", "name": "Long Fine Table", "base": "8c4b1:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "greathalltable", "item": "c09b56", "recipe": "8d8ed5", "edid": "ThornswoodFurnitureGreatHallTable", "name": "Great Hall Table", "base": "c1113:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "feasttable", "item": "7ebcd5", "recipe": "b378d7", "edid": "ThornswoodFurnitureFeastTable", "name": "Feast Table", "base": "c1114:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "finetable", "item": "99830f", "recipe": "6092a0", "edid": "ThornswoodFurnitureFineTable", "name": "Fine Table", "base": "c29df:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "broadfinetable", "item": "c69907", "recipe": "6d53ca", "edid": "ThornswoodFurnitureBroadFineTable", "name": "Broad Fine Table", "base": "6b28d:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "squarefinetable", "item": "a7e5dc", "recipe": "8c8512", "edid": "ThornswoodFurnitureSquareFineTable", "name": "Square Fine Table", "base": "d4a2c:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "narrowfinetable", "item": "8e129b", "recipe": "bf79a2", "edid": "ThornswoodFurnitureNarrowFineTable", "name": "Narrow Fine Table", "base": "c4d58:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "lowfinetable", "item": "c5122b", "recipe": "731d48", "edid": "ThornswoodFurnitureLowFineTable", "name": "Low Fine Table", "base": "c29e0:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20},
    {"key": "smalllowfinetable", "item": "6df434", "recipe": "a83217", "edid": "ThornswoodFurnitureSmallLowFineTable", "name": "Small Low Fine Table", "base": "c57aa:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20},
    {"key": "horseshoetablewithbenches", "item": "7f7519", "recipe": "92b8c1", "edid": "ThornswoodFurnitureHorseshoeTableWithBenches", "name": "Horseshoe Table with Benches", "base": "dfb39:Skyrim.esm", "type": "FURN", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 49},
    {"key": "greathalltablewithbenches", "item": "8b2fcf", "recipe": "bcefb3", "edid": "ThornswoodFurnitureGreatHallTableWithBenches", "name": "Great Hall Table with Benches", "base": "c0c2c:Skyrim.esm", "type": "FURN", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 49},
    {"key": "longfinetablewithabench", "item": "6a0f0b", "recipe": "8d8295", "edid": "ThornswoodFurnitureLongFineTableWithABench", "name": "Long Fine Table with a Bench", "base": "c07f2:Skyrim.esm", "type": "FURN", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 49},
    {"key": "longfinetablewithtwobenches", "item": "888495", "recipe": "784e4c", "edid": "ThornswoodFurnitureLongFineTableWithTwoBenches", "name": "Long Fine Table with Two Benches", "base": "c07f3:Skyrim.esm", "type": "FURN", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 49},
    {"key": "finetablewithabench", "item": "6ea32a", "recipe": "9feaed", "edid": "ThornswoodFurnitureFineTableWithABench", "name": "Fine Table with a Bench", "base": "c84d6:Skyrim.esm", "type": "FURN", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 49},
    {"key": "finetablewithtwobenches", "item": "6a1eaa", "recipe": "a04dd4", "edid": "ThornswoodFurnitureFineTableWithTwoBenches", "name": "Fine Table with Two Benches", "base": "c84d9:Skyrim.esm", "type": "FURN", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 49},
    {"key": "fineendtable", "item": "ceea36", "recipe": "9cbfd3", "edid": "ThornswoodFurnitureFineEndTable", "name": "Fine End Table", "base": "d5acf:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "roundfineendtable", "item": "b18163", "recipe": "d7f793", "edid": "ThornswoodFurnitureRoundFineEndTable", "name": "Round Fine End Table", "base": "d5ace:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "lowroundfineendtable", "item": "625879", "recipe": "a1367a", "edid": "ThornswoodFurnitureLowRoundFineEndTable", "name": "Low Round Fine End Table", "base": "d5ad0:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 21},
    {"key": "lowfineendtable", "item": "a83aa0", "recipe": "bdb145", "edid": "ThornswoodFurnitureLowFineEndTable", "name": "Low Fine End Table", "base": "d5ad1:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 21},
    {"key": "finenightstand", "item": "7af0e7", "recipe": "80de8c", "edid": "ThornswoodFurnitureFineNightstand", "name": "Fine Nightstand", "base": "8b0fb2:Thornswood-Content.esp", "type": "CONT", "category": "Tables and desks", "own": true, "like": "c2a06:Skyrim.esm", "kind": "Storage", "value": 44, "weight": 20, "mid": 32},
    {"key": "finesideboard", "item": "ac2bd9", "recipe": "7f2b9f", "edid": "ThornswoodFurnitureFineSideboard", "name": "Fine Sideboard", "base": "c29dd:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "uppertable", "item": "81f2d0", "recipe": "d5541d", "edid": "ThornswoodFurnitureUpperTable", "name": "Upper Table", "base": "7724b:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 30},
    {"key": "castlehalltable", "item": "839596", "recipe": "91a940", "edid": "ThornswoodFurnitureCastleHallTable", "name": "Castle Hall Table", "base": "77ffc:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 30},
    {"key": "uppertablewithabench", "item": "d23516", "recipe": "a479d4", "edid": "ThornswoodFurnitureUpperTableWithABench", "name": "Upper Table with a Bench", "base": "c07f4:Skyrim.esm", "type": "FURN", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 49},
    {"key": "uppertablewithtwobenches", "item": "c34633", "recipe": "7e9f64", "edid": "ThornswoodFurnitureUpperTableWithTwoBenches", "name": "Upper Table with Two Benches", "base": "c07f5:Skyrim.esm", "type": "FURN", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 49},
    {"key": "rounduppertable", "item": "c2e7c2", "recipe": "7c1844", "edid": "ThornswoodFurnitureRoundUpperTable", "name": "Round Upper Table", "base": "2136b:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 31},
    {"key": "squareuppertable", "item": "7fcf9d", "recipe": "811f06", "edid": "ThornswoodFurnitureSquareUpperTable", "name": "Square Upper Table", "base": "2136c:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "upperendtable", "item": "6e3777", "recipe": "81c0de", "edid": "ThornswoodFurnitureUpperEndTable", "name": "Upper End Table", "base": "d6ce5e:Thornswood-Content.esp", "type": "CONT", "category": "Tables and desks", "own": true, "like": "21366:Skyrim.esm", "kind": "Storage", "value": 44, "weight": 20, "mid": 38},
    {"key": "uppercornertable", "item": "a5695f", "recipe": "915495", "edid": "ThornswoodFurnitureUpperCornerTable", "name": "Upper Corner Table", "base": "d992d9:Thornswood-Content.esp", "type": "CONT", "category": "Tables and desks", "own": true, "like": "7df28:Skyrim.esm", "kind": "Storage", "value": 44, "weight": 20, "mid": 30},
    {"key": "uppernightstand", "item": "6b7943", "recipe": "69e588", "edid": "ThornswoodFurnitureUpperNightstand", "name": "Upper Nightstand", "base": "2136d:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20},
    {"key": "orcishtable", "item": "91b29e", "recipe": "bf5e9f", "edid": "ThornswoodFurnitureOrcishTable", "name": "Orcish Table", "base": "42d30:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "roundorcishtable", "item": "67d000", "recipe": "a3a0cf", "edid": "ThornswoodFurnitureRoundOrcishTable", "name": "Round Orcish Table", "base": "42d3d:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 31},
    {"key": "squareorcishtable", "item": "d5627a", "recipe": "657545", "edid": "ThornswoodFurnitureSquareOrcishTable", "name": "Square Orcish Table", "base": "42d32:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 32},
    {"key": "orcishendtable", "item": "99c168", "recipe": "8baa74", "edid": "ThornswoodFurnitureOrcishEndTable", "name": "Orcish End Table", "base": "a55f70:Thornswood-Content.esp", "type": "CONT", "category": "Tables and desks", "own": true, "like": "42d91:Skyrim.esm", "kind": "Storage", "value": 44, "weight": 20, "mid": 31},
    {"key": "commondesk", "item": "9ea1d7", "recipe": "bc1cea", "edid": "ThornswoodFurnitureCommonDesk", "name": "Common Desk", "base": "31f91:Dragonborn.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 55},
    {"key": "lowplanktable", "item": "64d695", "recipe": "b16824", "edid": "ThornswoodFurnitureLowPlankTable", "name": "Low Plank Table", "base": "31aca:Dragonborn.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20},
    {"key": "lownarrowtable", "item": "d612e0", "recipe": "bfb21f", "edid": "ThornswoodFurnitureLowNarrowTable", "name": "Low Narrow Table", "base": "31ac8:Dragonborn.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 27},
    {"key": "darkelftable", "item": "9d7023", "recipe": "79dbd3", "edid": "ThornswoodFurnitureDarkElfTable", "name": "Dark Elf Table", "base": "21744:Dragonborn.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20},
    {"key": "smalldarkelftable", "item": "9f513d", "recipe": "bf34a5", "edid": "ThornswoodFurnitureSmallDarkElfTable", "name": "Small Dark Elf Table", "base": "21745:Dragonborn.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20},
    {"key": "rounddarkelftable", "item": "ae9cb3", "recipe": "97ba09", "edid": "ThornswoodFurnitureRoundDarkElfTable", "name": "Round Dark Elf Table", "base": "21746:Dragonborn.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 31},
    {"key": "squaredarkelftable", "item": "d03266", "recipe": "d9d234", "edid": "ThornswoodFurnitureSquareDarkElfTable", "name": "Square Dark Elf Table", "base": "21747:Dragonborn.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20},
    {"key": "narrowdarkelftable", "item": "884b47", "recipe": "9d4cab", "edid": "ThornswoodFurnitureNarrowDarkElfTable", "name": "Narrow Dark Elf Table", "base": "21748:Dragonborn.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20},
    {"key": "dwarventable", "item": "772393", "recipe": "a4cdf9", "edid": "ThornswoodFurnitureDwarvenTable", "name": "Dwarven Table", "base": "63dee:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 28},
    {"key": "plaindwarventable", "item": "747919", "recipe": "94ab74", "edid": "ThornswoodFurniturePlainDwarvenTable", "name": "Plain Dwarven Table", "base": "63def:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 28},
    {"key": "narrowdwarventable", "item": "d3954a", "recipe": "739ef7", "edid": "ThornswoodFurnitureNarrowDwarvenTable", "name": "Narrow Dwarven Table", "base": "889af:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 28},
    {"key": "squaredwarventable", "item": "87194e", "recipe": "7d10de", "edid": "ThornswoodFurnitureSquareDwarvenTable", "name": "Square Dwarven Table", "base": "889b0:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 28},
    {"key": "dwarventablewithabench", "item": "d7211e", "recipe": "ca4963", "edid": "ThornswoodFurnitureDwarvenTableWithABench", "name": "Dwarven Table with a Bench", "base": "f5b9b:Skyrim.esm", "type": "FURN", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 49},
    {"key": "dwarventablewithtwobenches", "item": "b19b5e", "recipe": "9ab730", "edid": "ThornswoodFurnitureDwarvenTableWithTwoBenches", "name": "Dwarven Table with Two Benches", "base": "f5b9c:Skyrim.esm", "type": "FURN", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 49},
    {"key": "brokennordictable1", "item": "88e04a", "recipe": "97d8df", "edid": "ThornswoodFurnitureBrokenNordicTable1", "name": "Broken Nordic Table 1", "base": "3f7e0:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20, "mid": 28},
    {"key": "brokennordictable2", "item": "7115ab", "recipe": "cd9f31", "edid": "ThornswoodFurnitureBrokenNordicTable2", "name": "Broken Nordic Table 2", "base": "3f7e2:Skyrim.esm", "type": "STAT", "category": "Tables and desks", "value": 44, "weight": 20},
    {"key": "shelf", "item": "16042", "recipe": "160c2", "edid": "ThornswoodFurnitureShelf", "name": "Shelf", "base": "2e6cd:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 76},
    {"key": "commonhalfshelf", "item": "cc8802", "recipe": "752b45", "edid": "ThornswoodFurnitureCommonHalfShelf", "name": "Common Half Shelf", "base": "ce784:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 56},
    {"key": "lowcommoncupboard", "item": "abb5d1", "recipe": "9a0e95", "edid": "ThornswoodFurnitureLowCommonCupboard", "name": "Low Common Cupboard", "base": "ce786:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 32},
    {"key": "openlowcommonshelf", "item": "61c60b", "recipe": "9a9803", "edid": "ThornswoodFurnitureOpenLowCommonShelf", "name": "Open Low Common Shelf", "base": "df47b:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 32},
    {"key": "narrowlowcommonshelf", "item": "98ad15", "recipe": "a4ed0a", "edid": "ThornswoodFurnitureNarrowLowCommonShelf", "name": "Narrow Low Common Shelf", "base": "e2626:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 32},
    {"key": "commoncupboard", "item": "602264", "recipe": "b697fe", "edid": "ThornswoodFurnitureCommonCupboard", "name": "Common Cupboard", "base": "b0bc2a:Thornswood-Content.esp", "type": "CONT", "category": "Shelves and cupboards", "own": true, "like": "24ca4:Skyrim.esm", "kind": "Storage", "value": 54, "weight": 20, "mid": 76},
    {"key": "commonwardrobe", "item": "864930", "recipe": "7ce707", "edid": "ThornswoodFurnitureCommonWardrobe", "name": "Common Wardrobe", "base": "93860b:Thornswood-Content.esp", "type": "CONT", "category": "Shelves and cupboards", "own": true, "like": "24ca7:Skyrim.esm", "kind": "Storage", "value": 54, "weight": 20, "mid": 76},
    {"key": "commondresser", "item": "a1be7a", "recipe": "c17740", "edid": "ThornswoodFurnitureCommonDresser", "name": "Common Dresser", "base": "9a3085:Thornswood-Content.esp", "type": "CONT", "category": "Shelves and cupboards", "own": true, "like": "24ca5:Skyrim.esm", "kind": "Storage", "value": 54, "weight": 20, "mid": 31},
    {"key": "narrowcommonshelf", "item": "6ed5e3", "recipe": "a416b5", "edid": "ThornswoodFurnitureNarrowCommonShelf", "name": "Narrow Common Shelf", "base": "31ac6:Dragonborn.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 76},
    {"key": "slimcommonshelf", "item": "98e27c", "recipe": "62944f", "edid": "ThornswoodFurnitureSlimCommonShelf", "name": "Slim Common Shelf", "base": "31ac7:Dragonborn.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 76},
    {"key": "smallwallshelf", "item": "6f0fa5", "recipe": "a3b070", "edid": "ThornswoodFurnitureSmallWallShelf", "name": "Small Wall Shelf", "base": "31ad6:Dragonborn.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20},
    {"key": "widefineshelf", "item": "d855f2", "recipe": "bc08d6", "edid": "ThornswoodFurnitureWideFineShelf", "name": "Wide Fine Shelf", "base": "6b2af:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 101},
    {"key": "tallfineshelf", "item": "72bef1", "recipe": "c97b1a", "edid": "ThornswoodFurnitureTallFineShelf", "name": "Tall Fine Shelf", "base": "c29db:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 100},
    {"key": "fineshelf", "item": "8163da", "recipe": "7ec590", "edid": "ThornswoodFurnitureFineShelf", "name": "Fine Shelf", "base": "c29dc:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 80},
    {"key": "lowfineshelf", "item": "8211b4", "recipe": "9e57f3", "edid": "ThornswoodFurnitureLowFineShelf", "name": "Low Fine Shelf", "base": "c29f5:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 58},
    {"key": "slimfineshelf", "item": "6203fd", "recipe": "da05ce", "edid": "ThornswoodFurnitureSlimFineShelf", "name": "Slim Fine Shelf", "base": "c8471:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 100},
    {"key": "finecornershelf", "item": "c88866", "recipe": "cb2555", "edid": "ThornswoodFurnitureFineCornerShelf", "name": "Fine Corner Shelf", "base": "c29da:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 78},
    {"key": "finewallshelf", "item": "8c65cf", "recipe": "a2f5d2", "edid": "ThornswoodFurnitureFineWallShelf", "name": "Fine Wall Shelf", "base": "c4be5:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 114},
    {"key": "longfinewallshelf", "item": "86d799", "recipe": "6ab6c3", "edid": "ThornswoodFurnitureLongFineWallShelf", "name": "Long Fine Wall Shelf", "base": "c4be3:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 106},
    {"key": "finedressershelf", "item": "6ac0ec", "recipe": "b8c350", "edid": "ThornswoodFurnitureFineDresserShelf", "name": "Fine Dresser Shelf", "base": "c29d9:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 119},
    {"key": "finedresser", "item": "ba5e7c", "recipe": "afdabb", "edid": "ThornswoodFurnitureFineDresser", "name": "Fine Dresser", "base": "8c6682:Thornswood-Content.esp", "type": "CONT", "category": "Shelves and cupboards", "own": true, "like": "c4d4e:Skyrim.esm", "kind": "Storage", "value": 54, "weight": 20, "mid": 32},
    {"key": "finecupboard", "item": "d75590", "recipe": "67deff", "edid": "ThornswoodFurnitureFineCupboard", "name": "Fine Cupboard", "base": "65d87c:Thornswood-Content.esp", "type": "CONT", "category": "Shelves and cupboards", "own": true, "like": "c4d4f:Skyrim.esm", "kind": "Storage", "value": 54, "weight": 20, "mid": 32},
    {"key": "finewardrobe", "item": "8d556d", "recipe": "6f436c", "edid": "ThornswoodFurnitureFineWardrobe", "name": "Fine Wardrobe", "base": "a409dc:Thornswood-Content.esp", "type": "CONT", "category": "Shelves and cupboards", "own": true, "like": "6b303:Skyrim.esm", "kind": "Storage", "value": 54, "weight": 20, "mid": 94},
    {"key": "finecoatrack", "item": "af400b", "recipe": "70311b", "edid": "ThornswoodFurnitureFineCoatRack", "name": "Fine Coat Rack", "base": "c6cb5:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 78},
    {"key": "uppershelf", "item": "950804", "recipe": "738a61", "edid": "ThornswoodFurnitureUpperShelf", "name": "Upper Shelf", "base": "2136e:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 84},
    {"key": "lowuppershelf", "item": "6592dc", "recipe": "a48462", "edid": "ThornswoodFurnitureLowUpperShelf", "name": "Low Upper Shelf", "base": "fb41c:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 38},
    {"key": "uppercupboard", "item": "641bc1", "recipe": "896632", "edid": "ThornswoodFurnitureUpperCupboard", "name": "Upper Cupboard", "base": "b2b583:Thornswood-Content.esp", "type": "CONT", "category": "Shelves and cupboards", "own": true, "like": "21364:Skyrim.esm", "kind": "Storage", "value": 54, "weight": 20, "mid": 84},
    {"key": "upperdresser", "item": "7510bf", "recipe": "604038", "edid": "ThornswoodFurnitureUpperDresser", "name": "Upper Dresser", "base": "64b35c:Thornswood-Content.esp", "type": "CONT", "category": "Shelves and cupboards", "own": true, "like": "21365:Skyrim.esm", "kind": "Storage", "value": 54, "weight": 20, "mid": 38},
    {"key": "upperwardrobe", "item": "b49ec7", "recipe": "928bc2", "edid": "ThornswoodFurnitureUpperWardrobe", "name": "Upper Wardrobe", "base": "6734f6:Thornswood-Content.esp", "type": "CONT", "category": "Shelves and cupboards", "own": true, "like": "21362:Skyrim.esm", "kind": "Storage", "value": 54, "weight": 20, "mid": 84},
    {"key": "orcishshelf", "item": "962427", "recipe": "c00cae", "edid": "ThornswoodFurnitureOrcishShelf", "name": "Orcish Shelf", "base": "42d44:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 78},
    {"key": "orcishdresser", "item": "8e8076", "recipe": "76d7ac", "edid": "ThornswoodFurnitureOrcishDresser", "name": "Orcish Dresser", "base": "abc7b9:Thornswood-Content.esp", "type": "CONT", "category": "Shelves and cupboards", "own": true, "like": "42dbb:Skyrim.esm", "kind": "Storage", "value": 54, "weight": 20, "mid": 31},
    {"key": "collegebookcase", "item": "65bd82", "recipe": "ad517d", "edid": "ThornswoodFurnitureCollegeBookcase", "name": "College Bookcase", "base": "d8a219:Thornswood-Content.esp", "type": "CONT", "category": "Shelves and cupboards", "own": true, "like": "109d86:Skyrim.esm", "kind": "Storage", "value": 54, "weight": 20, "mid": 100},
    {"key": "whiterunwallshelf", "item": "7239ab", "recipe": "ad4535", "edid": "ThornswoodFurnitureWhiterunWallShelf", "name": "Whiterun Wall Shelf", "base": "33245:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20},
    {"key": "darkelfshelf", "item": "d30841", "recipe": "c09df1", "edid": "ThornswoodFurnitureDarkElfShelf", "name": "Dark Elf Shelf", "base": "21740:Dragonborn.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20},
    {"key": "darkelfhalfshelf", "item": "b3fd6c", "recipe": "be7871", "edid": "ThornswoodFurnitureDarkElfHalfShelf", "name": "Dark Elf Half Shelf", "base": "21741:Dragonborn.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20},
    {"key": "lowdarkelfshelf", "item": "6f82f7", "recipe": "63769e", "edid": "ThornswoodFurnitureLowDarkElfShelf", "name": "Low Dark Elf Shelf", "base": "21742:Dragonborn.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20},
    {"key": "narrowdarkelfshelf", "item": "635dab", "recipe": "d7a4bb", "edid": "ThornswoodFurnitureNarrowDarkElfShelf", "name": "Narrow Dark Elf Shelf", "base": "21743:Dragonborn.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20},
    {"key": "dwarvendresser", "item": "a5689a", "recipe": "badbf8", "edid": "ThornswoodFurnitureDwarvenDresser", "name": "Dwarven Dresser", "base": "cd87b2:Thornswood-Content.esp", "type": "CONT", "category": "Shelves and cupboards", "own": true, "like": "1eddd:Skyrim.esm", "kind": "Storage", "value": 54, "weight": 20, "mid": 37},
    {"key": "narrowdwarvenshelf", "item": "c05a6e", "recipe": "75fa9b", "edid": "ThornswoodFurnitureNarrowDwarvenShelf", "name": "Narrow Dwarven Shelf", "base": "1edd8:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 48},
    {"key": "dwarvenshelf", "item": "d2cf05", "recipe": "7e5cab", "edid": "ThornswoodFurnitureDwarvenShelf", "name": "Dwarven Shelf", "base": "1edd9:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 48},
    {"key": "lowdwarvenshelf", "item": "7cb35d", "recipe": "9a389d", "edid": "ThornswoodFurnitureLowDwarvenShelf", "name": "Low Dwarven Shelf", "base": "1edda:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 34},
    {"key": "narrowsoliddwarvenshelf", "item": "cc2bf3", "recipe": "9cb75c", "edid": "ThornswoodFurnitureNarrowSolidDwarvenShelf", "name": "Narrow Solid Dwarven Shelf", "base": "1edd5:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 48},
    {"key": "soliddwarvenshelf", "item": "c15c6b", "recipe": "82f774", "edid": "ThornswoodFurnitureSolidDwarvenShelf", "name": "Solid Dwarven Shelf", "base": "1edd6:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 48},
    {"key": "lowsoliddwarvenshelf", "item": "7e082e", "recipe": "897cd5", "edid": "ThornswoodFurnitureLowSolidDwarvenShelf", "name": "Low Solid Dwarven Shelf", "base": "1edd7:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 34},
    {"key": "largenordicshelf", "item": "918556", "recipe": "a42a23", "edid": "ThornswoodFurnitureLargeNordicShelf", "name": "Large Nordic Shelf", "base": "37e89:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 96},
    {"key": "lowlargenordicshelf", "item": "7556ae", "recipe": "938ccc", "edid": "ThornswoodFurnitureLowLargeNordicShelf", "name": "Low Large Nordic Shelf", "base": "37e8b:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 39},
    {"key": "nordicshelf", "item": "705702", "recipe": "6e40a2", "edid": "ThornswoodFurnitureNordicShelf", "name": "Nordic Shelf", "base": "37e8d:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 122},
    {"key": "lownordicshelf", "item": "b90fe8", "recipe": "b7be37", "edid": "ThornswoodFurnitureLowNordicShelf", "name": "Low Nordic Shelf", "base": "37e8f:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 64},
    {"key": "brokennordicshelf1", "item": "985e71", "recipe": "603dae", "edid": "ThornswoodFurnitureBrokenNordicShelf1", "name": "Broken Nordic Shelf 1", "base": "3f7e4:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20},
    {"key": "brokennordicshelf2", "item": "82ea31", "recipe": "d6e10b", "edid": "ThornswoodFurnitureBrokenNordicShelf2", "name": "Broken Nordic Shelf 2", "base": "3f7e6:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20, "mid": 37},
    {"key": "brokennordicshelf3", "item": "adb3d9", "recipe": "c38f2e", "edid": "ThornswoodFurnitureBrokenNordicShelf3", "name": "Broken Nordic Shelf 3", "base": "3f7e8:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20},
    {"key": "brokennordicshelf4", "item": "99fdd5", "recipe": "7c765e", "edid": "ThornswoodFurnitureBrokenNordicShelf4", "name": "Broken Nordic Shelf 4", "base": "3f7ea:Skyrim.esm", "type": "STAT", "category": "Shelves and cupboards", "value": 54, "weight": 20},
    {"key": "bed", "item": "16006", "recipe": "16086", "edid": "ThornswoodFurnitureBed", "name": "Bed", "base": "30091:Skyrim.esm", "type": "FURN", "category": "Beds", "value": 108, "weight": 30, "mid": 36},
    {"key": "doublebed", "item": "16007", "recipe": "16087", "edid": "ThornswoodFurnitureDoubleBed", "name": "Double Bed", "base": "3b6e8:Skyrim.esm", "type": "FURN", "category": "Beds", "value": 108, "weight": 30, "mid": 36},
    {"key": "finedoublebed", "item": "16008", "recipe": "16088", "edid": "ThornswoodFurnitureFineDoubleBed", "name": "Fine Double Bed", "base": "6b3d3:Skyrim.esm", "type": "FURN", "category": "Beds", "value": 108, "weight": 30, "mid": 54},
    {"key": "canopiedfinedoublebed", "item": "cc75ed", "recipe": "a02cb4", "edid": "ThornswoodFurnitureCanopiedFineDoubleBed", "name": "Canopied Fine Double Bed", "base": "c2a0e:Skyrim.esm", "type": "FURN", "category": "Beds", "value": 108, "weight": 30, "mid": 85},
    {"key": "finebed", "item": "a83e9a", "recipe": "72f1f5", "edid": "ThornswoodFurnitureFineBed", "name": "Fine Bed", "base": "6b36b:Skyrim.esm", "type": "FURN", "category": "Beds", "value": 108, "weight": 30, "mid": 54},
    {"key": "upperbed", "item": "c76a78", "recipe": "d72535", "edid": "ThornswoodFurnitureUpperBed", "name": "Upper Bed", "base": "21377:Skyrim.esm", "type": "FURN", "category": "Beds", "value": 108, "weight": 30, "mid": 46},
    {"key": "upperdoublebed", "item": "775fcf", "recipe": "776653", "edid": "ThornswoodFurnitureUpperDoubleBed", "name": "Upper Double Bed", "base": "21376:Skyrim.esm", "type": "FURN", "category": "Beds", "value": 108, "weight": 30, "mid": 46},
    {"key": "orcishbed", "item": "b91617", "recipe": "6ed7c4", "edid": "ThornswoodFurnitureOrcishBed", "name": "Orcish Bed", "base": "42ac8:Skyrim.esm", "type": "FURN", "category": "Beds", "value": 108, "weight": 30, "mid": 36},
    {"key": "orcishdoublebed", "item": "cf2f81", "recipe": "9ac8d0", "edid": "ThornswoodFurnitureOrcishDoubleBed", "name": "Orcish Double Bed", "base": "42ac7:Skyrim.esm", "type": "FURN", "category": "Beds", "value": 108, "weight": 30, "mid": 36},
    {"key": "darkelfbed", "item": "88bc85", "recipe": "a40a4f", "edid": "ThornswoodFurnitureDarkElfBed", "name": "Dark Elf Bed", "base": "21749:Dragonborn.esm", "type": "FURN", "category": "Beds", "value": 108, "weight": 30, "mid": 52},
    {"key": "darkelfdoublebed", "item": "a6821a", "recipe": "8bd73d", "edid": "ThornswoodFurnitureDarkElfDoubleBed", "name": "Dark Elf Double Bed", "base": "32802:Dragonborn.esm", "type": "FURN", "category": "Beds", "value": 108, "weight": 30, "mid": 52},
    {"key": "dwarvenbed", "item": "66b57b", "recipe": "74f6e2", "edid": "ThornswoodFurnitureDwarvenBed", "name": "Dwarven Bed", "base": "66014:Skyrim.esm", "type": "FURN", "category": "Beds", "value": 108, "weight": 30, "mid": 29},
    {"key": "dwarvendoublebed", "item": "79235e", "recipe": "7c4079", "edid": "ThornswoodFurnitureDwarvenDoubleBed", "name": "Dwarven Double Bed", "base": "66023:Skyrim.esm", "type": "FURN", "category": "Beds", "value": 108, "weight": 30, "mid": 29},
    {"key": "chest", "item": "16009", "recipe": "16089", "edid": "ThornswoodFurnitureChest", "name": "Chest", "base": "f3923:Skyrim.esm", "type": "CONT", "category": "Chests and containers", "value": 67, "weight": 20},
    {"key": "largechest", "item": "1600a", "recipe": "1608a", "edid": "ThornswoodFurnitureLargeChest", "name": "Large Chest", "base": "f8476:Skyrim.esm", "type": "CONT", "category": "Chests and containers", "value": 67, "weight": 20},
    {"key": "finechest", "item": "cf7fde", "recipe": "a1d9fe", "edid": "ThornswoodFurnitureFineChest", "name": "Fine Chest", "base": "d65d42:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "6b30e:Skyrim.esm", "value": 67, "weight": 20},
    {"key": "upperchest", "item": "a76ffd", "recipe": "6a0082", "edid": "ThornswoodFurnitureUpperChest", "name": "Upper Chest", "base": "a86339:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "8370:HearthFires.esm", "value": 67, "weight": 20, "mid": 24},
    {"key": "dwarvenchest", "item": "99314c", "recipe": "8729f8", "edid": "ThornswoodFurnitureDwarvenChest", "name": "Dwarven Chest", "base": "a0514a:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "14f0c:Dawnguard.esm", "value": 67, "weight": 20},
    {"key": "largedwarvenchest", "item": "925d7c", "recipe": "b7d79f", "edid": "ThornswoodFurnitureLargeDwarvenChest", "name": "Large Dwarven Chest", "base": "6ceaa2:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "2aabb:Dragonborn.esm", "value": 67, "weight": 20},
    {"key": "largedwarvenurn", "item": "9cab11", "recipe": "9aa340", "edid": "ThornswoodFurnitureLargeDwarvenUrn", "name": "Large Dwarven Urn", "base": "8aea10:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "3278a:Skyrim.esm", "value": 67, "weight": 20, "mid": 53},
    {"key": "soulcairnchest", "item": "be8dd7", "recipe": "9c94a3", "edid": "ThornswoodFurnitureSoulCairnChest", "name": "Soul Cairn Chest", "base": "c09453:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "15461:Dawnguard.esm", "value": 67, "weight": 20},
    {"key": "tallsoulcairnchest", "item": "8c4d52", "recipe": "7fe180", "edid": "ThornswoodFurnitureTallSoulCairnChest", "name": "Tall Soul Cairn Chest", "base": "a77a1f:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "1692a:Dawnguard.esm", "value": 67, "weight": 20, "mid": 29},
    {"key": "snowelfchest", "item": "8e1b61", "recipe": "8749ef", "edid": "ThornswoodFurnitureSnowElfChest", "name": "Snow Elf Chest", "base": "d51a04:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "739b:Dawnguard.esm", "value": 67, "weight": 20, "mid": 22},
    {"key": "smallnordicchest", "item": "b41433", "recipe": "7d8ee1", "edid": "ThornswoodFurnitureSmallNordicChest", "name": "Small Nordic Chest", "base": "a9b35b:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "2aac1:Dragonborn.esm", "value": 67, "weight": 20},
    {"key": "apocryphapod", "item": "81eb6e", "recipe": "8d527e", "edid": "ThornswoodFurnitureApocryphaPod", "name": "Apocrypha Pod", "base": "73a89a:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "2c460:Dragonborn.esm", "value": 67, "weight": 20, "mid": 42},
    {"key": "largeapocryphapod", "item": "b6b188", "recipe": "c584f7", "edid": "ThornswoodFurnitureLargeApocryphaPod", "name": "Large Apocrypha Pod", "base": "b98927:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "2c461:Dragonborn.esm", "value": 67, "weight": 20, "mid": 52},
    {"key": "spidercraftingchest", "item": "99963e", "recipe": "8f3cb9", "edid": "ThornswoodFurnitureSpiderCraftingChest", "name": "Spider Crafting Chest", "base": "c60f99:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "1705c:Dragonborn.esm", "value": 67, "weight": 20, "mid": 38},
    {"key": "strongbox", "item": "800424", "recipe": "c4fbee", "edid": "ThornswoodFurnitureStrongbox", "name": "Strongbox", "base": "a5ce61:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "9424c:Skyrim.esm", "value": 67, "weight": 20},
    {"key": "safe", "item": "a897b3", "recipe": "d35a1e", "edid": "ThornswoodFurnitureSafe", "name": "Safe", "base": "d1b0ed:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "103397:Skyrim.esm", "value": 67, "weight": 20, "mid": 33},
    {"key": "barrel", "item": "c8f793", "recipe": "687bbe", "edid": "ThornswoodFurnitureBarrel", "name": "Barrel", "base": "8154bf:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "1046b1:Skyrim.esm", "value": 67, "weight": 20, "mid": 40},
    {"key": "closedbarrel", "item": "91a53d", "recipe": "61bb71", "edid": "ThornswoodFurnitureClosedBarrel", "name": "Closed Barrel", "base": "10c0e3:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20, "mid": 40},
    {"key": "markedbarrel", "item": "8e55e9", "recipe": "bebd47", "edid": "ThornswoodFurnitureMarkedBarrel", "name": "Marked Barrel", "base": "98302d:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "3abe4:Dragonborn.esm", "value": 67, "weight": 20, "mid": 40},
    {"key": "hallofvalorbarrel", "item": "c6e0ea", "recipe": "798814", "edid": "ThornswoodFurnitureHallOfValorBarrel", "name": "Hall of Valor Barrel", "base": "ad453e:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "60752:Skyrim.esm", "value": 67, "weight": 20, "mid": 40},
    {"key": "meadbarrel", "item": "8e509d", "recipe": "7c9d58", "edid": "ThornswoodFurnitureMeadBarrel", "name": "Mead Barrel", "base": "1e3a3:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20, "mid": 22},
    {"key": "greatmeadbarrel", "item": "7e7afc", "recipe": "9e6055", "edid": "ThornswoodFurnitureGreatMeadBarrel", "name": "Great Mead Barrel", "base": "6068f:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "rainbarrel", "item": "7bd63d", "recipe": "876e14", "edid": "ThornswoodFurnitureRainBarrel", "name": "Rain Barrel", "base": "92129:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20, "mid": 192},
    {"key": "standingbrewerycask", "item": "a48471", "recipe": "d1596b", "edid": "ThornswoodFurnitureStandingBreweryCask", "name": "Standing Brewery Cask", "base": "7f871:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20, "mid": 49},
    {"key": "lyingbrewerycask", "item": "b10a37", "recipe": "ace0cf", "edid": "ThornswoodFurnitureLyingBreweryCask", "name": "Lying Brewery Cask", "base": "a6451:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "openbrewerycask", "item": "64d3a7", "recipe": "8742ac", "edid": "ThornswoodFurnitureOpenBreweryCask", "name": "Open Brewery Cask", "base": "7f872:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20, "mid": 58},
    {"key": "dwarvenbarrel", "item": "663b2a", "recipe": "a27413", "edid": "ThornswoodFurnitureDwarvenBarrel", "name": "Dwarven Barrel", "base": "ace9e:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20, "mid": 44},
    {"key": "longopencrate", "item": "cfdfc7", "recipe": "aa5d77", "edid": "ThornswoodFurnitureLongOpenCrate", "name": "Long Open Crate", "base": "dae80:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "opencrate", "item": "95d1e3", "recipe": "a1b874", "edid": "ThornswoodFurnitureOpenCrate", "name": "Open Crate", "base": "dae82:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "crate", "item": "afaa86", "recipe": "7131b5", "edid": "ThornswoodFurnitureCrate", "name": "Crate", "base": "7a603:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "eastempirecrate", "item": "9674cd", "recipe": "6314e7", "edid": "ThornswoodFurnitureEastEmpireCrate", "name": "Free Skyrim Trading Company Crate", "base": "e8e79:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "lowcrate", "item": "71d6cf", "recipe": "d55cf4", "edid": "ThornswoodFurnitureLowCrate", "name": "Low Crate", "base": "7a609:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "squarecrate", "item": "84ce08", "recipe": "6707c3", "edid": "ThornswoodFurnitureSquareCrate", "name": "Square Crate", "base": "7a617:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "squareeastempirecrate", "item": "988ffe", "recipe": "b95f2c", "edid": "ThornswoodFurnitureSquareEastEmpireCrate", "name": "Square Free Skyrim Trading Company Crate", "base": "e8e76:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "plainsquarecrate", "item": "a73a06", "recipe": "cda667", "edid": "ThornswoodFurniturePlainSquareCrate", "name": "Plain Square Crate", "base": "7a619:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "longcrate", "item": "9d6840", "recipe": "ad83d4", "edid": "ThornswoodFurnitureLongCrate", "name": "Long Crate", "base": "7a605:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "longeastempirecrate", "item": "71df07", "recipe": "6e6857", "edid": "ThornswoodFurnitureLongEastEmpireCrate", "name": "Long Free Skyrim Trading Company Crate", "base": "e8e7f:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "lowlongcrate", "item": "613340", "recipe": "78886b", "edid": "ThornswoodFurnitureLowLongCrate", "name": "Low Long Crate", "base": "7a60b:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "widelongcrate", "item": "85c9ba", "recipe": "7e1183", "edid": "ThornswoodFurnitureWideLongCrate", "name": "Wide Long Crate", "base": "7a60d:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "plainlongcrate", "item": "b78037", "recipe": "7233d4", "edid": "ThornswoodFurniturePlainLongCrate", "name": "Plain Long Crate", "base": "7a610:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "widelongeastempirecrate", "item": "6c97c1", "recipe": "d4e7ed", "edid": "ThornswoodFurnitureWideLongEastEmpireCrate", "name": "Wide Long Free Skyrim Trading Company Crate", "base": "e8e7e:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "longfinecrate", "item": "da0536", "recipe": "cef921", "edid": "ThornswoodFurnitureLongFineCrate", "name": "Long Fine Crate", "base": "c6cba:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "finecrate", "item": "d270c0", "recipe": "646b68", "edid": "ThornswoodFurnitureFineCrate", "name": "Fine Crate", "base": "c6cbc:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "lowlongfinecrate", "item": "bd759e", "recipe": "77729f", "edid": "ThornswoodFurnitureLowLongFineCrate", "name": "Low Long Fine Crate", "base": "d4ee1:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "lowfinecrate", "item": "76c1a3", "recipe": "69cb77", "edid": "ThornswoodFurnitureLowFineCrate", "name": "Low Fine Crate", "base": "d4ee0:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "darkelfcrate", "item": "c92ff5", "recipe": "c4a51b", "edid": "ThornswoodFurnitureDarkElfCrate", "name": "Dark Elf Crate", "base": "2173e:Dragonborn.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "smalldarkelfcrate", "item": "681da0", "recipe": "b8e22d", "edid": "ThornswoodFurnitureSmallDarkElfCrate", "name": "Small Dark Elf Crate", "base": "2173f:Dragonborn.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "coffin", "item": "9ff68b", "recipe": "9fa676", "edid": "ThornswoodFurnitureCoffin", "name": "Coffin", "base": "a0233a:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "eb093:Skyrim.esm", "value": 67, "weight": 20, "mid": 20},
    {"key": "opencoffin", "item": "67c324", "recipe": "6d9cc7", "edid": "ThornswoodFurnitureOpenCoffin", "name": "Open Coffin", "base": "eb094:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20},
    {"key": "opencoffinwiththelidoff", "item": "9b66e3", "recipe": "9ec5bd", "edid": "ThornswoodFurnitureOpenCoffinWithTheLidOff", "name": "Open Coffin with the Lid Off", "base": "eb09a:Skyrim.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20, "mid": 20},
    {"key": "dwarvenburialurn", "item": "cb5c7b", "recipe": "6fbf4f", "edid": "ThornswoodFurnitureDwarvenBurialUrn", "name": "Dwarven Burial Urn", "base": "bd4bb6:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "f8120:Skyrim.esm", "value": 67, "weight": 20, "mid": 20},
    {"key": "solitudeburialurn", "item": "70b297", "recipe": "84846f", "edid": "ThornswoodFurnitureSolitudeBurialUrn", "name": "Solitude Burial Urn", "base": "7973d0:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "8617f:Skyrim.esm", "value": 67, "weight": 20, "mid": 33},
    {"key": "whiterunburialurn", "item": "77bd2e", "recipe": "a08105", "edid": "ThornswoodFurnitureWhiterunBurialUrn", "name": "Whiterun Burial Urn", "base": "94c70b:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "e4258:Skyrim.esm", "value": 67, "weight": 20, "mid": 42},
    {"key": "burialurnonastand", "item": "d09ead", "recipe": "d4f2cb", "edid": "ThornswoodFurnitureBurialUrnOnAStand", "name": "Burial Urn on a Stand", "base": "d3766d:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "f93dd:Skyrim.esm", "value": 67, "weight": 20, "mid": 44},
    {"key": "largesack", "item": "a6d95f", "recipe": "843fef", "edid": "ThornswoodFurnitureLargeSack", "name": "Large Sack", "base": "d9cfb5:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "10e886:Skyrim.esm", "value": 67, "weight": 20},
    {"key": "slumpedlargesack", "item": "d07866", "recipe": "79c894", "edid": "ThornswoodFurnitureSlumpedLargeSack", "name": "Slumped Large Sack", "base": "ad6303:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "10e887:Skyrim.esm", "value": 67, "weight": 20},
    {"key": "tallsack", "item": "8a1c71", "recipe": "a89569", "edid": "ThornswoodFurnitureTallSack", "name": "Tall Sack", "base": "c0550d:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "97f64:Skyrim.esm", "value": 67, "weight": 20},
    {"key": "flatsack", "item": "bc47f2", "recipe": "ac27c8", "edid": "ThornswoodFurnitureFlatSack", "name": "Flat Sack", "base": "9bf4e2:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "97f68:Skyrim.esm", "value": 67, "weight": 20},
    {"key": "smallsack", "item": "c1910f", "recipe": "88a8fb", "edid": "ThornswoodFurnitureSmallSack", "name": "Small Sack", "base": "9b240f:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "97f66:Skyrim.esm", "value": 67, "weight": 20},
    {"key": "smallflatsack", "item": "c73c19", "recipe": "6e1877", "edid": "ThornswoodFurnitureSmallFlatSack", "name": "Small Flat Sack", "base": "8998a4:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "97f6a:Skyrim.esm", "value": 67, "weight": 20},
    {"key": "lyinglargesack", "item": "c2ee31", "recipe": "9058cd", "edid": "ThornswoodFurnitureLyingLargeSack", "name": "Lying Large Sack", "base": "81522c:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "689a:Dawnguard.esm", "value": 67, "weight": 20},
    {"key": "knapsack", "item": "89ae7a", "recipe": "bec607", "edid": "ThornswoodFurnitureKnapsack", "name": "Knapsack", "base": "7bba7e:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "1722d:Skyrim.esm", "value": 67, "weight": 20, "mid": 23},
    {"key": "satchel", "item": "722b36", "recipe": "672840", "edid": "ThornswoodFurnitureSatchel", "name": "Satchel", "base": "d42c5a:Thornswood-Content.esp", "type": "CONT", "category": "Chests and containers", "own": true, "like": "af265:Skyrim.esm", "value": 67, "weight": 20},
    {"key": "handcartcrate", "item": "645350", "recipe": "6b8a17", "edid": "ThornswoodFurnitureHandcartCrate", "name": "Handcart Crate", "base": "3a121:Dragonborn.esm", "type": "STAT", "category": "Chests and containers", "kind": "Decoration", "value": 67, "weight": 20, "mid": 34},
    {"key": "glazedcandles", "item": "92c9e0", "recipe": "ab092d", "edid": "ThornswoodFurnitureGlazedCandles", "name": "Glazed Candles", "base": "c841c:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "trayofglazedcandles", "item": "7ca4cc", "recipe": "b5fb0e", "edid": "ThornswoodFurnitureTrayOfGlazedCandles", "name": "Tray of Glazed Candles", "base": "c842b:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "silverplatter", "item": "8d5a85", "recipe": "9ebcd4", "edid": "ThornswoodFurnitureSilverPlatter", "name": "Silver Platter", "base": "f5837:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "horntablecandle", "item": "bc9147", "recipe": "b76761", "edid": "ThornswoodFurnitureHornTableCandle", "name": "Horn Table Candle", "base": "1f24a:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "hornfloorcandle", "item": "833b24", "recipe": "620e68", "edid": "ThornswoodFurnitureHornFloorCandle", "name": "Horn Floor Candle", "base": "1f249:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": 64},
    {"key": "hornwallcandle", "item": "627a2b", "recipe": "61e82f", "edid": "ThornswoodFurnitureHornWallCandle", "name": "Horn Wall Candle", "base": "1f248:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "rieklingcandle", "item": "66b7a2", "recipe": "cb4a75", "edid": "ThornswoodFurnitureRieklingCandle", "name": "Riekling Candle", "base": "2b5f9:Dragonborn.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": 75},
    {"key": "linensheet", "item": "80b16e", "recipe": "c979cb", "edid": "ThornswoodFurnitureLinenSheet", "name": "Linen Sheet", "base": "34cd8:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "foldedlinensheet", "item": "d47f25", "recipe": "6b8273", "edid": "ThornswoodFurnitureFoldedLinenSheet", "name": "Folded Linen Sheet", "base": "34cd9:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "castlehalltablecloth", "item": "d383d2", "recipe": "c53288", "edid": "ThornswoodFurnitureCastleHallTablecloth", "name": "Castle Hall Tablecloth", "base": "78001:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": 36},
    {"key": "longtablecloth", "item": "7ca6d4", "recipe": "ca83f7", "edid": "ThornswoodFurnitureLongTablecloth", "name": "Long Tablecloth", "base": "e29f4:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": 44},
    {"key": "feasttablecloth", "item": "8999a7", "recipe": "836fd2", "edid": "ThornswoodFurnitureFeastTablecloth", "name": "Feast Tablecloth", "base": "dee13:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": 44},
    {"key": "squaretablecloth", "item": "9f5d6c", "recipe": "bc63b1", "edid": "ThornswoodFurnitureSquareTablecloth", "name": "Square Tablecloth", "base": "dee3c:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": 44},
    {"key": "rolledrug1", "item": "6d7d32", "recipe": "937a89", "edid": "ThornswoodFurnitureRolledRug1", "name": "Rolled Rug 1", "base": "b787c:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "rolledrug2", "item": "b3abb2", "recipe": "87383d", "edid": "ThornswoodFurnitureRolledRug2", "name": "Rolled Rug 2", "base": "93d2a:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "rolledrug3", "item": "cf432f", "recipe": "ba6b89", "edid": "ThornswoodFurnitureRolledRug3", "name": "Rolled Rug 3", "base": "93d2c:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "rolledrug4", "item": "8ec7a0", "recipe": "c18f8e", "edid": "ThornswoodFurnitureRolledRug4", "name": "Rolled Rug 4", "base": "93d2e:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "rolledrug5", "item": "6ad7b1", "recipe": "b20354", "edid": "ThornswoodFurnitureRolledRug5", "name": "Rolled Rug 5", "base": "93d31:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "rolledrug6", "item": "cf84c2", "recipe": "ae3490", "edid": "ThornswoodFurnitureRolledRug6", "name": "Rolled Rug 6", "base": "93d33:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "rolledrug7", "item": "753aaf", "recipe": "849fa7", "edid": "ThornswoodFurnitureRolledRug7", "name": "Rolled Rug 7", "base": "93d35:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "rolledrug8", "item": "6d108f", "recipe": "8e7fe9", "edid": "ThornswoodFurnitureRolledRug8", "name": "Rolled Rug 8", "base": "93d37:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "smallfirewoodpile", "item": "ca60c8", "recipe": "60fb29", "edid": "ThornswoodFurnitureSmallFirewoodPile", "name": "Small Firewood Pile", "base": "185b6:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "firewoodpile", "item": "d823b3", "recipe": "9caf59", "edid": "ThornswoodFurnitureFirewoodPile", "name": "Firewood Pile", "base": "185b5:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": 26},
    {"key": "largefirewoodpile", "item": "d0c277", "recipe": "b2f551", "edid": "ThornswoodFurnitureLargeFirewoodPile", "name": "Large Firewood Pile", "base": "185b2:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": 30},
    {"key": "firewoodrick", "item": "7725fe", "recipe": "cf9d5a", "edid": "ThornswoodFurnitureFirewoodRick", "name": "Firewood Rick", "base": "10acc2:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": 71},
    {"key": "mountedantlers", "item": "86c4b0", "recipe": "9c1904", "edid": "ThornswoodFurnitureMountedAntlers", "name": "Mounted Antlers", "base": "3fa65:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "mounteddoehead", "item": "d46426", "recipe": "730b88", "edid": "ThornswoodFurnitureMountedDoeHead", "name": "Mounted Doe Head", "base": "3fa2b:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "mountedelkhead", "item": "d1ab71", "recipe": "6c123f", "edid": "ThornswoodFurnitureMountedElkHead", "name": "Mounted Elk Head", "base": "3f94e:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "mountedslaughterfish", "item": "d5a8ea", "recipe": "b58660", "edid": "ThornswoodFurnitureMountedSlaughterfish", "name": "Mounted Slaughterfish", "base": "3858f:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "herbdryingrack", "item": "af71fb", "recipe": "84887f", "edid": "ThornswoodFurnitureHerbDryingRack", "name": "Herb Drying Rack", "base": "b9bea:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": 22},
    {"key": "hangingherbrack", "item": "8561ae", "recipe": "696ce0", "edid": "ThornswoodFurnitureHangingHerbRack", "name": "Hanging Herb Rack", "base": "dcca1:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": 26},
    {"key": "falmerbasket", "item": "d96f45", "recipe": "9ecc00", "edid": "ThornswoodFurnitureFalmerBasket", "name": "Falmer Basket", "base": "122e9:Dawnguard.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "tallfalmerbasket", "item": "637c05", "recipe": "74ea64", "edid": "ThornswoodFurnitureTallFalmerBasket", "name": "Tall Falmer Basket", "base": "122ea:Dawnguard.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": 32},
    {"key": "leatherjournal", "item": "8fea02", "recipe": "beb0d1", "edid": "ThornswoodFurnitureLeatherJournal", "name": "Leather Journal", "base": "1542e:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "wornjournal", "item": "d3d245", "recipe": "baab8d", "edid": "ThornswoodFurnitureWornJournal", "name": "Worn Journal", "base": "15438:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "fineroomdivider", "item": "62b64d", "recipe": "b98558", "edid": "ThornswoodFurnitureFineRoomDivider", "name": "Fine Room Divider", "base": "c84be:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": 78},
    {"key": "mannequinbase", "item": "76a639", "recipe": "63f7f5", "edid": "ThornswoodFurnitureMannequinBase", "name": "Mannequin Base", "base": "b578:HearthFires.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "candlehearthhallsign", "item": "86b0c3", "recipe": "99c326", "edid": "ThornswoodFurnitureCandlehearthHallSign", "name": "Candlehearth Hall Sign", "base": "10e3b7:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": -75},
    {"key": "beartrophy", "item": "bc0150", "recipe": "a843b2", "edid": "ThornswoodFurnitureBearTrophy", "name": "Bear Trophy", "base": "15bd2:HearthFires.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": 89},
    {"key": "dwarvenspidertrophy", "item": "bfa97c", "recipe": "a57426", "edid": "ThornswoodFurnitureDwarvenSpiderTrophy", "name": "Dwarven Spider Trophy", "base": "15bd9:HearthFires.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "dwarvenspheretrophy", "item": "b08427", "recipe": "c282bf", "edid": "ThornswoodFurnitureDwarvenSphereTrophy", "name": "Dwarven Sphere Trophy", "base": "15bd8:HearthFires.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "trolltrophy", "item": "69e113", "recipe": "c7e49c", "edid": "ThornswoodFurnitureTrollTrophy", "name": "Troll Trophy", "base": "15be3:HearthFires.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "frosttrolltrophy", "item": "9bdbbd", "recipe": "c5359c", "edid": "ThornswoodFurnitureFrostTrollTrophy", "name": "Frost Troll Trophy", "base": "15be4:HearthFires.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "cowtrophy", "item": "7b8bab", "recipe": "c4d314", "edid": "ThornswoodFurnitureCowTrophy", "name": "Cow Trophy", "base": "15bd4:HearthFires.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": 52},
    {"key": "deertrophy", "item": "75278d", "recipe": "a0147c", "edid": "ThornswoodFurnitureDeerTrophy", "name": "Deer Trophy", "base": "15bda:HearthFires.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "goattrophy", "item": "c3bcb6", "recipe": "60542a", "edid": "ThornswoodFurnitureGoatTrophy", "name": "Goat Trophy", "base": "15bdd:HearthFires.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "dragonskulltrophy", "item": "cdc537", "recipe": "7bc329", "edid": "ThornswoodFurnitureDragonSkullTrophy", "name": "Dragon Skull Trophy", "base": "15bd5:HearthFires.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": 40},
    {"key": "wolftrophy", "item": "d1c4cf", "recipe": "822334", "edid": "ThornswoodFurnitureWolfTrophy", "name": "Wolf Trophy", "base": "15be6:HearthFires.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "icewolftrophy", "item": "75e9da", "recipe": "cf1ab0", "edid": "ThornswoodFurnitureIceWolfTrophy", "name": "Ice Wolf Trophy", "base": "15be5:HearthFires.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": 39},
    {"key": "skeevertrophy", "item": "da5b37", "recipe": "b0b95b", "edid": "ThornswoodFurnitureSkeeverTrophy", "name": "Skeever Trophy", "base": "15bdf:HearthFires.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "slaughterfishtrophy", "item": "cce26a", "recipe": "9b320a", "edid": "ThornswoodFurnitureSlaughterfishTrophy", "name": "Slaughterfish Trophy", "base": "15be0:HearthFires.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2},
    {"key": "raggedflagonsign", "item": "a22e31", "recipe": "67347f", "edid": "ThornswoodFurnitureRaggedFlagonSign", "name": "Ragged Flagon Sign", "base": "349cb:Skyrim.esm", "type": "STAT", "category": "Small odds and ends", "value": 17, "weight": 2, "mid": -44},
    {"key": "jorrvaskrhallrug", "item": "d681ad", "recipe": "b950a9", "edid": "ThornswoodFurnitureJorrvaskrHallRug", "name": "Jorrvaskr Hall Rug", "base": "79577:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "rug1", "item": "b1bb9e", "recipe": "686442", "edid": "ThornswoodFurnitureRug1", "name": "Rug 1", "base": "93d39:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "rug2", "item": "cb30f8", "recipe": "d6f319", "edid": "ThornswoodFurnitureRug2", "name": "Rug 2", "base": "93d3b:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "rug3", "item": "86268c", "recipe": "a1dbaf", "edid": "ThornswoodFurnitureRug3", "name": "Rug 3", "base": "93d3d:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "rug4", "item": "ae9de7", "recipe": "ce5bdc", "edid": "ThornswoodFurnitureRug4", "name": "Rug 4", "base": "93d3f:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "rug5", "item": "718a6c", "recipe": "ac04ba", "edid": "ThornswoodFurnitureRug5", "name": "Rug 5", "base": "93d41:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "rug6", "item": "74da45", "recipe": "d08bf7", "edid": "ThornswoodFurnitureRug6", "name": "Rug 6", "base": "93d43:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "rug7", "item": "617fa0", "recipe": "73b23f", "edid": "ThornswoodFurnitureRug7", "name": "Rug 7", "base": "93d45:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "rug8", "item": "a16a34", "recipe": "8b2635", "edid": "ThornswoodFurnitureRug8", "name": "Rug 8", "base": "93d47:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "longrug1", "item": "76b8a8", "recipe": "9fa905", "edid": "ThornswoodFurnitureLongRug1", "name": "Long Rug 1", "base": "b7e3e:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "longrug2", "item": "b1f784", "recipe": "a71c4c", "edid": "ThornswoodFurnitureLongRug2", "name": "Long Rug 2", "base": "b7e40:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "rug9", "item": "ac759d", "recipe": "bb36a4", "edid": "ThornswoodFurnitureRug9", "name": "Rug 9", "base": "bf9cf:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "smallrug", "item": "d2301e", "recipe": "a1879a", "edid": "ThornswoodFurnitureSmallRug", "name": "Small Rug", "base": "bf9d1:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "runnerrug", "item": "63cc81", "recipe": "ad2bf3", "edid": "ThornswoodFurnitureRunnerRug", "name": "Runner Rug", "base": "bf9d3:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "longrunnerrug", "item": "af197a", "recipe": "bc7241", "edid": "ThornswoodFurnitureLongRunnerRug", "name": "Long Runner Rug", "base": "bf9d5:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "roundrug1", "item": "6db919", "recipe": "c0630c", "edid": "ThornswoodFurnitureRoundRug1", "name": "Round Rug 1", "base": "95498:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "roundrug2", "item": "7b0633", "recipe": "b06d57", "edid": "ThornswoodFurnitureRoundRug2", "name": "Round Rug 2", "base": "954a3:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "roundrug3", "item": "755db0", "recipe": "609b70", "edid": "ThornswoodFurnitureRoundRug3", "name": "Round Rug 3", "base": "954a4:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "roundrug4", "item": "d57fdb", "recipe": "d35287", "edid": "ThornswoodFurnitureRoundRug4", "name": "Round Rug 4", "base": "954a5:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "hiderug1", "item": "b203cb", "recipe": "883d9f", "edid": "ThornswoodFurnitureHideRug1", "name": "Hide Rug 1", "base": "5c015:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "hiderug2", "item": "708ac9", "recipe": "70d5b1", "edid": "ThornswoodFurnitureHideRug2", "name": "Hide Rug 2", "base": "5c016:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "hiderug3", "item": "a36ac0", "recipe": "dac68f", "edid": "ThornswoodFurnitureHideRug3", "name": "Hide Rug 3", "base": "5c017:Skyrim.esm", "type": "STAT", "category": "Rugs", "value": 46, "weight": 5},
    {"key": "imperialbanner", "item": "75235a", "recipe": "c58296", "edid": "ThornswoodFurnitureImperialBanner", "name": "Imperial Banner", "base": "60166:Skyrim.esm", "type": "STAT", "category": "Curtains and banners", "value": 46, "weight": 3, "mid": 210},
    {"key": "stormcloakbanner", "item": "b9ea95", "recipe": "ba43a8", "edid": "ThornswoodFurnitureStormcloakBanner", "name": "Stormcloak Banner", "base": "60165:Skyrim.esm", "type": "STAT", "category": "Curtains and banners", "value": 46, "weight": 3, "mid": 210},
    {"key": "thalmorbanner", "item": "697d68", "recipe": "d1334d", "edid": "ThornswoodFurnitureThalmorBanner", "name": "Thalmor Banner", "base": "fed43:Skyrim.esm", "type": "STAT", "category": "Curtains and banners", "value": 46, "weight": 3},
    {"key": "smalljorrvaskrbanner", "item": "603339", "recipe": "d05967", "edid": "ThornswoodFurnitureSmallJorrvaskrBanner", "name": "Small Jorrvaskr Banner", "base": "78020:Skyrim.esm", "type": "STAT", "category": "Curtains and banners", "value": 46, "weight": 3, "mid": -80},
    {"key": "jorrvaskrbanner", "item": "cc4d4c", "recipe": "7e8ed6", "edid": "ThornswoodFurnitureJorrvaskrBanner", "name": "Jorrvaskr Banner", "base": "bbce8:Skyrim.esm", "type": "STAT", "category": "Curtains and banners", "value": 46, "weight": 3, "mid": 152},
    {"key": "tallcastlecurtain", "item": "c8d34a", "recipe": "b64cc2", "edid": "ThornswoodFurnitureTallCastleCurtain", "name": "Tall Castle Curtain", "base": "e29f6:Skyrim.esm", "type": "STAT", "category": "Curtains and banners", "value": 46, "weight": 3, "mid": 280},
    {"key": "plaintallcastlecurtain", "item": "a04831", "recipe": "63a66c", "edid": "ThornswoodFurniturePlainTallCastleCurtain", "name": "Plain Tall Castle Curtain", "base": "e3ee6:Skyrim.esm", "type": "STAT", "category": "Curtains and banners", "value": 46, "weight": 3, "mid": 280},
    {"key": "shortcastlecurtain", "item": "d4a64b", "recipe": "854db4", "edid": "ThornswoodFurnitureShortCastleCurtain", "name": "Short Castle Curtain", "base": "e2a1e:Skyrim.esm", "type": "STAT", "category": "Curtains and banners", "value": 46, "weight": 3, "mid": 464},
    {"key": "plainshortcastlecurtain", "item": "a5e2f3", "recipe": "9d8051", "edid": "ThornswoodFurniturePlainShortCastleCurtain", "name": "Plain Short Castle Curtain", "base": "e3ee7:Skyrim.esm", "type": "STAT", "category": "Curtains and banners", "value": 46, "weight": 3, "mid": 464},
    {"key": "hallofvalordrapery", "item": "8335a8", "recipe": "70a97c", "edid": "ThornswoodFurnitureHallOfValorDrapery", "name": "Hall of Valor Drapery", "base": "e9d65:Skyrim.esm", "type": "STAT", "category": "Curtains and banners", "value": 46, "weight": 3, "mid": 104},
    {"key": "hanginghide1", "item": "96df43", "recipe": "9ab03e", "edid": "ThornswoodFurnitureHangingHide1", "name": "Hanging Hide 1", "base": "5c035:Skyrim.esm", "type": "STAT", "category": "Curtains and banners", "value": 46, "weight": 3},
    {"key": "hanginghide2", "item": "8b4c91", "recipe": "8a36d1", "edid": "ThornswoodFurnitureHangingHide2", "name": "Hanging Hide 2", "base": "5c036:Skyrim.esm", "type": "STAT", "category": "Curtains and banners", "value": 46, "weight": 3},
    {"key": "bedroll", "item": "16005", "recipe": "16085", "edid": "ThornswoodFurnitureBedroll", "name": "Bedroll", "base": "36ed3:Skyrim.esm", "type": "FURN", "category": "Bedrolls", "road": true, "value": 46, "weight": 6},
    {"key": "laidoutbedroll", "item": "8fd0ea", "recipe": "67e4cd", "edid": "ThornswoodFurnitureLaidOutBedroll", "name": "Laid-Out Bedroll", "base": "b8371:Skyrim.esm", "type": "FURN", "category": "Bedrolls", "value": 46, "weight": 6},
    {"key": "haypallet", "item": "84a986", "recipe": "6bafd5", "edid": "ThornswoodFurnitureHayPallet", "name": "Hay Pallet", "base": "1899d:Skyrim.esm", "type": "FURN", "category": "Bedrolls", "value": 46, "weight": 6},
    {"key": "hornchandelier", "item": "600296", "recipe": "c61de6", "edid": "ThornswoodFurnitureHornChandelier", "name": "Horn Chandelier", "base": "24f20:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 96},
    {"key": "lowhornchandelier", "item": "c78574", "recipe": "9c9641", "edid": "ThornswoodFurnitureLowHornChandelier", "name": "Low Horn Chandelier", "base": "5ad5b:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "litcandlelantern", "item": "d8c535", "recipe": "750580", "edid": "ThornswoodFurnitureLitCandleLantern", "name": "Lit Candle Lantern", "base": "2d847:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 20},
    {"key": "candlelantern", "item": "a40ece", "recipe": "85d0b4", "edid": "ThornswoodFurnitureCandleLantern", "name": "Candle Lantern", "base": "9151c:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "darkelflanternpost", "item": "707433", "recipe": "64bffe", "edid": "ThornswoodFurnitureDarkElfLanternPost", "name": "Dark Elf Lantern Post", "base": "39129:Dragonborn.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": -153},
    {"key": "darkelfwalllantern", "item": "833890", "recipe": "a61494", "edid": "ThornswoodFurnitureDarkElfWallLantern", "name": "Dark Elf Wall Lantern", "base": "3912a:Dragonborn.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": -71},
    {"key": "darkelflantern1", "item": "80f763", "recipe": "d550f8", "edid": "ThornswoodFurnitureDarkElfLantern1", "name": "Dark Elf Lantern 1", "base": "39bb6:Dragonborn.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "darkelflantern2", "item": "d3e71f", "recipe": "d90960", "edid": "ThornswoodFurnitureDarkElfLantern2", "name": "Dark Elf Lantern 2", "base": "39bb8:Dragonborn.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "darkelflantern3", "item": "b26fc2", "recipe": "7ccfaf", "edid": "ThornswoodFurnitureDarkElfLantern3", "name": "Dark Elf Lantern 3", "base": "39bb9:Dragonborn.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "darkelflantern4", "item": "bec589", "recipe": "b45f32", "edid": "ThornswoodFurnitureDarkElfLantern4", "name": "Dark Elf Lantern 4", "base": "39bba:Dragonborn.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "ravenrocklanternpost", "item": "9f7c83", "recipe": "cb24c0", "edid": "ThornswoodFurnitureRavenRockLanternPost", "name": "Raven Rock Lantern Post", "base": "39e51:Dragonborn.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 74},
    {"key": "smalldwarvenbrazier", "item": "ba2f83", "recipe": "618fbf", "edid": "ThornswoodFurnitureSmallDwarvenBrazier", "name": "Small Dwarven Brazier", "base": "20fdd:Dragonborn.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 35},
    {"key": "dwarvenpedestalbrazier", "item": "84c2d1", "recipe": "71075b", "edid": "ThornswoodFurnitureDwarvenPedestalBrazier", "name": "Dwarven Pedestal Brazier", "base": "2652c:Dragonborn.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 72},
    {"key": "readingroombrazier", "item": "8797d9", "recipe": "a7dc79", "edid": "ThornswoodFurnitureReadingRoomBrazier", "name": "Reading Room Brazier", "base": "264fa:Dragonborn.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 66},
    {"key": "dwarvenfirepot", "item": "d4987a", "recipe": "a886f8", "edid": "ThornswoodFurnitureDwarvenFirepot", "name": "Dwarven Firepot", "base": "2652d:Dragonborn.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8},
    {"key": "readingroomfirepot", "item": "9a624d", "recipe": "8b7ed9", "edid": "ThornswoodFurnitureReadingRoomFirepot", "name": "Reading Room Firepot", "base": "264f7:Dragonborn.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8},
    {"key": "dwarvenchandelier", "item": "d73400", "recipe": "c47799", "edid": "ThornswoodFurnitureDwarvenChandelier", "name": "Dwarven Chandelier", "base": "30ad2:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 154},
    {"key": "baredwarvenchandelier", "item": "ce3519", "recipe": "a3d95c", "edid": "ThornswoodFurnitureBareDwarvenChandelier", "name": "Bare Dwarven Chandelier", "base": "8d28b:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 156},
    {"key": "litbaredwarvenchandelier", "item": "9ec741", "recipe": "9db946", "edid": "ThornswoodFurnitureLitBareDwarvenChandelier", "name": "Lit Bare Dwarven Chandelier", "base": "e769b:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 404},
    {"key": "flickeringbaredwarvenchandelier", "item": "9461f1", "recipe": "6694d0", "edid": "ThornswoodFurnitureFlickeringBareDwarvenChandelier", "name": "Flickering Bare Dwarven Chandelier", "base": "e7c30:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 406},
    {"key": "litdwarvenchandelier", "item": "cda60b", "recipe": "6e19cb", "edid": "ThornswoodFurnitureLitDwarvenChandelier", "name": "Lit Dwarven Chandelier", "base": "e769a:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 150},
    {"key": "flickeringdwarvenchandelier", "item": "85c334", "recipe": "6b36aa", "edid": "ThornswoodFurnitureFlickeringDwarvenChandelier", "name": "Flickering Dwarven Chandelier", "base": "e7c2f:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 150},
    {"key": "simpledwarvenchandelier", "item": "b26337", "recipe": "8f6511", "edid": "ThornswoodFurnitureSimpleDwarvenChandelier", "name": "Simple Dwarven Chandelier", "base": "8d28a:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 155},
    {"key": "litsimpledwarvenchandelier", "item": "a9085d", "recipe": "906a08", "edid": "ThornswoodFurnitureLitSimpleDwarvenChandelier", "name": "Lit Simple Dwarven Chandelier", "base": "e72c6:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 150},
    {"key": "flickeringsimpledwarvenchandelier", "item": "698460", "recipe": "c99626", "edid": "ThornswoodFurnitureFlickeringSimpleDwarvenChandelier", "name": "Flickering Simple Dwarven Chandelier", "base": "e7c31:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 150},
    {"key": "longdwarvenchandelier", "item": "67908f", "recipe": "d84d1d", "edid": "ThornswoodFurnitureLongDwarvenChandelier", "name": "Long Dwarven Chandelier", "base": "6b36a:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 290},
    {"key": "litlongdwarvenchandelier", "item": "8d0edc", "recipe": "6ac5ca", "edid": "ThornswoodFurnitureLitLongDwarvenChandelier", "name": "Lit Long Dwarven Chandelier", "base": "e72c7:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 290},
    {"key": "flickeringlongdwarvenchandelier", "item": "ad3aa1", "recipe": "da3ca3", "edid": "ThornswoodFurnitureFlickeringLongDwarvenChandelier", "name": "Flickering Long Dwarven Chandelier", "base": "e7c2e:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 290},
    {"key": "dwarvenfloorlantern", "item": "899e2a", "recipe": "8f5da8", "edid": "ThornswoodFurnitureDwarvenFloorLantern", "name": "Dwarven Floor Lantern", "base": "5adea:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 74},
    {"key": "litdwarvenfloorlantern", "item": "d30e3c", "recipe": "bc65bc", "edid": "ThornswoodFurnitureLitDwarvenFloorLantern", "name": "Lit Dwarven Floor Lantern", "base": "e72c8:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 94},
    {"key": "flickeringdwarvenfloorlantern", "item": "d389cb", "recipe": "7e1f8a", "edid": "ThornswoodFurnitureFlickeringDwarvenFloorLantern", "name": "Flickering Dwarven Floor Lantern", "base": "e7c2d:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 86},
    {"key": "dwarvenwallsconce", "item": "c41c65", "recipe": "cacefb", "edid": "ThornswoodFurnitureDwarvenWallSconce", "name": "Dwarven Wall Sconce", "base": "30ad1:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8},
    {"key": "talldwarvenwallsconce", "item": "98c690", "recipe": "a5c00a", "edid": "ThornswoodFurnitureTallDwarvenWallSconce", "name": "Tall Dwarven Wall Sconce", "base": "5addd:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8},
    {"key": "smalldwarvenwallsconce", "item": "6672f4", "recipe": "8dfa19", "edid": "ThornswoodFurnitureSmallDwarvenWallSconce", "name": "Small Dwarven Wall Sconce", "base": "5adfd:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "smallopendwarvenwallsconce", "item": "72dff1", "recipe": "d36499", "edid": "ThornswoodFurnitureSmallOpenDwarvenWallSconce", "name": "Small Open Dwarven Wall Sconce", "base": "5ae7c:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "dwarvensconcecover", "item": "c97acc", "recipe": "d84d20", "edid": "ThornswoodFurnitureDwarvenSconceCover", "name": "Dwarven Sconce Cover", "base": "5ade3:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 100},
    {"key": "imperialbrazier", "item": "ad1cbe", "recipe": "7c6951", "edid": "ThornswoodFurnitureImperialBrazier", "name": "Imperial Brazier", "base": "5f227:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "litimperialcandelabra", "item": "610278", "recipe": "637a6b", "edid": "ThornswoodFurnitureLitImperialCandelabra", "name": "Lit Imperial Candelabra", "base": "5f222:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 56},
    {"key": "talllitimperialcandelabra", "item": "a2e8f0", "recipe": "8df3fc", "edid": "ThornswoodFurnitureTallLitImperialCandelabra", "name": "Tall Lit Imperial Candelabra", "base": "ce026:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 84},
    {"key": "imperialcandelabra", "item": "9f2ee3", "recipe": "60f926", "edid": "ThornswoodFurnitureImperialCandelabra", "name": "Imperial Candelabra", "base": "5f223:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 56},
    {"key": "bareimperialcandelabra", "item": "74746a", "recipe": "6080af", "edid": "ThornswoodFurnitureBareImperialCandelabra", "name": "Bare Imperial Candelabra", "base": "5f221:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 52},
    {"key": "imperialcandle", "item": "a298f7", "recipe": "c80882", "edid": "ThornswoodFurnitureImperialCandle", "name": "Imperial Candle", "base": "c56c4:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "litimperialchandelier", "item": "ba000b", "recipe": "b612eb", "edid": "ThornswoodFurnitureLitImperialChandelier", "name": "Lit Imperial Chandelier", "base": "5f21d:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 138},
    {"key": "brightimperialchandelier", "item": "cb4aa0", "recipe": "68bdb0", "edid": "ThornswoodFurnitureBrightImperialChandelier", "name": "Bright Imperial Chandelier", "base": "c4bc2:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 120},
    {"key": "grandimperialchandelier", "item": "6eedcd", "recipe": "a1cd98", "edid": "ThornswoodFurnitureGrandImperialChandelier", "name": "Grand Imperial Chandelier", "base": "c4bc1:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 117},
    {"key": "imperialchandelier", "item": "8ce6b8", "recipe": "a8153b", "edid": "ThornswoodFurnitureImperialChandelier", "name": "Imperial Chandelier", "base": "5f21e:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 138},
    {"key": "bareimperialchandelier", "item": "9d1260", "recipe": "78b2ea", "edid": "ThornswoodFurnitureBareImperialChandelier", "name": "Bare Imperial Chandelier", "base": "5d6e8:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 138},
    {"key": "wideimperialwallsconce", "item": "8dda10", "recipe": "71d64d", "edid": "ThornswoodFurnitureWideImperialWallSconce", "name": "Wide Imperial Wall Sconce", "base": "5d6e9:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "litwideimperialwallsconce", "item": "aefb96", "recipe": "9015f8", "edid": "ThornswoodFurnitureLitWideImperialWallSconce", "name": "Lit Wide Imperial Wall Sconce", "base": "5d6ea:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "barewideimperialwallsconce", "item": "cefaf7", "recipe": "96781d", "edid": "ThornswoodFurnitureBareWideImperialWallSconce", "name": "Bare Wide Imperial Wall Sconce", "base": "5d6e3:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "litimperialwallsconce", "item": "b05950", "recipe": "6a21f0", "edid": "ThornswoodFurnitureLitImperialWallSconce", "name": "Lit Imperial Wall Sconce", "base": "5d6e4:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "brightimperialwallsconce", "item": "b2aa72", "recipe": "c72365", "edid": "ThornswoodFurnitureBrightImperialWallSconce", "name": "Bright Imperial Wall Sconce", "base": "5d6e5:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "imperialwallsconce", "item": "83bf3a", "recipe": "cfb260", "edid": "ThornswoodFurnitureImperialWallSconce", "name": "Imperial Wall Sconce", "base": "5d6e6:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "bareimperialwallsconce", "item": "d97378", "recipe": "9d8e04", "edid": "ThornswoodFurnitureBareImperialWallSconce", "name": "Bare Imperial Wall Sconce", "base": "5d6e7:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "hangingmarkarthbrazier", "item": "a90d8d", "recipe": "93d388", "edid": "ThornswoodFurnitureHangingMarkarthBrazier", "name": "Hanging Markarth Brazier", "base": "100d15:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 59},
    {"key": "hangingmarkarthwallbrazier", "item": "ad7a7d", "recipe": "99e381", "edid": "ThornswoodFurnitureHangingMarkarthWallBrazier", "name": "Hanging Markarth Wall Brazier", "base": "100d1e:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 68},
    {"key": "markarthbrazierbracket", "item": "6c11fa", "recipe": "794506", "edid": "ThornswoodFurnitureMarkarthBrazierBracket", "name": "Markarth Brazier Bracket", "base": "102ea8:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 129},
    {"key": "riftenlamppost", "item": "9beea3", "recipe": "c62906", "edid": "ThornswoodFurnitureRiftenLampPost", "name": "Riften Lamp Post", "base": "1097e7:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 116},
    {"key": "barenordiccandlesconce", "item": "b26988", "recipe": "7a0f43", "edid": "ThornswoodFurnitureBareNordicCandleSconce", "name": "Bare Nordic Candle Sconce", "base": "7ea44:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "nordiccandlesconce", "item": "a79c82", "recipe": "7b195b", "edid": "ThornswoodFurnitureNordicCandleSconce", "name": "Nordic Candle Sconce", "base": "7ea46:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "litnordiccandlesconce", "item": "77ceaa", "recipe": "b32083", "edid": "ThornswoodFurnitureLitNordicCandleSconce", "name": "Lit Nordic Candle Sconce", "base": "7ea40:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "brightnordiccandlesconce", "item": "b043b6", "recipe": "c73a49", "edid": "ThornswoodFurnitureBrightNordicCandleSconce", "name": "Bright Nordic Candle Sconce", "base": "7ea42:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "nordicfloorlamp", "item": "b74a42", "recipe": "ae91bc", "edid": "ThornswoodFurnitureNordicFloorLamp", "name": "Nordic Floor Lamp", "base": "368b4:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 50},
    {"key": "tallnordicfloorlamp", "item": "bb9b5a", "recipe": "902ba4", "edid": "ThornswoodFurnitureTallNordicFloorLamp", "name": "Tall Nordic Floor Lamp", "base": "368c0:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 40},
    {"key": "litnordicfloorlamp", "item": "ae0dab", "recipe": "993882", "edid": "ThornswoodFurnitureLitNordicFloorLamp", "name": "Lit Nordic Floor Lamp", "base": "368b2:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 38},
    {"key": "littallnordicfloorlamp", "item": "82afa9", "recipe": "cb2f59", "edid": "ThornswoodFurnitureLitTallNordicFloorLamp", "name": "Lit Tall Nordic Floor Lamp", "base": "368be:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 40},
    {"key": "smallnordicfloorlamp", "item": "9cfb35", "recipe": "9baa0e", "edid": "ThornswoodFurnitureSmallNordicFloorLamp", "name": "Small Nordic Floor Lamp", "base": "368c4:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "plainsmallnordicfloorlamp", "item": "bf3700", "recipe": "c33146", "edid": "ThornswoodFurniturePlainSmallNordicFloorLamp", "name": "Plain Small Nordic Floor Lamp", "base": "368ba:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "litsmallnordicfloorlamp", "item": "8cfcbc", "recipe": "b0679b", "edid": "ThornswoodFurnitureLitSmallNordicFloorLamp", "name": "Lit Small Nordic Floor Lamp", "base": "368b8:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "litplainsmallnordicfloorlamp", "item": "d8dd68", "recipe": "aa119b", "edid": "ThornswoodFurnitureLitPlainSmallNordicFloorLamp", "name": "Lit Plain Small Nordic Floor Lamp", "base": "368c2:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "nordicceilingbrazier", "item": "8c68e8", "recipe": "d630a9", "edid": "ThornswoodFurnitureNordicCeilingBrazier", "name": "Nordic Ceiling Brazier", "base": "1b061:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 51},
    {"key": "largenordicfloorbrazier", "item": "9c32ec", "recipe": "b37d4b", "edid": "ThornswoodFurnitureLargeNordicFloorBrazier", "name": "Large Nordic Floor Brazier", "base": "19e27:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 53},
    {"key": "nordicbrazier", "item": "96cf1e", "recipe": "b61eee", "edid": "ThornswoodFurnitureNordicBrazier", "name": "Nordic Brazier", "base": "183f5:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 47},
    {"key": "nordicbrazieronabase", "item": "bf9d44", "recipe": "644f39", "edid": "ThornswoodFurnitureNordicBrazierOnABase", "name": "Nordic Brazier on a Base", "base": "194b9:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 54},
    {"key": "longnordichangingbrazier", "item": "a2ad5a", "recipe": "7da707", "edid": "ThornswoodFurnitureLongNordicHangingBrazier", "name": "Long Nordic Hanging Brazier", "base": "1b063:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 524},
    {"key": "nordichangingbrazier", "item": "b04e73", "recipe": "735d47", "edid": "ThornswoodFurnitureNordicHangingBrazier", "name": "Nordic Hanging Brazier", "base": "1b065:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 415},
    {"key": "nordicwallbrazier", "item": "91bd7d", "recipe": "cc2844", "edid": "ThornswoodFurnitureNordicWallBrazier", "name": "Nordic Wall Brazier", "base": "1b410:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8},
    {"key": "nordicruinschandelier", "item": "93226c", "recipe": "7480cf", "edid": "ThornswoodFurnitureNordicRuinsChandelier", "name": "Nordic Ruins Chandelier", "base": "12dbf:Dawnguard.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8},
    {"key": "silvercandlestick", "item": "740123", "recipe": "af0593", "edid": "ThornswoodFurnitureSilverCandlestick", "name": "Silver Candlestick", "base": "86017:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 24},
    {"key": "branchedsilvercandlestick", "item": "822307", "recipe": "a6ac44", "edid": "ThornswoodFurnitureBranchedSilverCandlestick", "name": "Branched Silver Candlestick", "base": "86016:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 24},
    {"key": "shortsilvercandlestick", "item": "b3857a", "recipe": "7d5643", "edid": "ThornswoodFurnitureShortSilverCandlestick", "name": "Short Silver Candlestick", "base": "86015:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3},
    {"key": "hallofvalorbrazier", "item": "9f2b8a", "recipe": "8da94a", "edid": "ThornswoodFurnitureHallOfValorBrazier", "name": "Hall of Valor Brazier", "base": "bd064:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 54},
    {"key": "windhelmbrazier", "item": "cc8d7e", "recipe": "c6654e", "edid": "ThornswoodFurnitureWindhelmBrazier", "name": "Windhelm Brazier", "base": "93a89:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 50},
    {"key": "whiterunbrazier", "item": "d7719b", "recipe": "bfac5a", "edid": "ThornswoodFurnitureWhiterunBrazier", "name": "Whiterun Brazier", "base": "8278d:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": -20},
    {"key": "whiterunbrazierbowl", "item": "737a4b", "recipe": "b8852a", "edid": "ThornswoodFurnitureWhiterunBrazierBowl", "name": "Whiterun Brazier Bowl", "base": "8278c:Skyrim.esm", "type": "STAT", "category": "Lights", "size": "small", "value": 14, "weight": 3, "mid": 20},
    {"key": "apocryphasconce", "item": "77d42d", "recipe": "c3996e", "edid": "ThornswoodFurnitureApocryphaSconce", "name": "Apocrypha Sconce", "base": "278a0:Dragonborn.esm", "type": "STAT", "category": "Lights", "size": "large", "value": 42, "weight": 8, "mid": 162},
    {"key": "oldanvil", "item": "70e6d3", "recipe": "c62ef7", "edid": "ThornswoodFurnitureOldAnvil", "name": "Old Anvil", "base": "1bcc2:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "small", "value": 14, "weight": 3, "mid": 30},
    {"key": "riftencookingspit", "item": "718aef", "recipe": "7ee125", "edid": "ThornswoodFurnitureRiftenCookingSpit", "name": "Riften Cooking Spit", "base": "10d3db:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "small", "value": 14, "weight": 3, "mid": 55},
    {"key": "smallcookingspit", "item": "7d34d8", "recipe": "969c17", "edid": "ThornswoodFurnitureSmallCookingSpit", "name": "Small Cooking Spit", "base": "1018e3:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "small", "value": 14, "weight": 3, "mid": 34},
    {"key": "farmhousecookingspit", "item": "7ab9ea", "recipe": "c8dac7", "edid": "ThornswoodFurnitureFarmhouseCookingSpit", "name": "Farmhouse Cooking Spit", "base": "10c73a:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "small", "value": 14, "weight": 3, "mid": 58},
    {"key": "cookingstand", "item": "bfa970", "recipe": "70f249", "edid": "ThornswoodFurnitureCookingStand", "name": "Cooking Stand", "base": "108183:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "small", "value": 14, "weight": 3, "mid": 32},
    {"key": "cookingstandoverstones", "item": "99b121", "recipe": "9ade50", "edid": "ThornswoodFurnitureCookingStandOverStones", "name": "Cooking Stand over Stones", "base": "108b4e:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "small", "value": 14, "weight": 3, "mid": 33},
    {"key": "roastingspit", "item": "78efd6", "recipe": "67f19b", "edid": "ThornswoodFurnitureRoastingSpit", "name": "Roasting Spit", "base": "10411b:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "large", "value": 42, "weight": 10, "mid": 56},
    {"key": "wallroastingspit", "item": "6cb289", "recipe": "c18670", "edid": "ThornswoodFurnitureWallRoastingSpit", "name": "Wall Roasting Spit", "base": "10411d:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "large", "value": 42, "weight": 10, "mid": 99},
    {"key": "hearthspit", "item": "7428d7", "recipe": "aed72c", "edid": "ThornswoodFurnitureHearthSpit", "name": "Hearth Spit", "base": "33274:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "large", "value": 42, "weight": 10, "mid": 34},
    {"key": "metalcage", "item": "88f7d3", "recipe": "d06cb5", "edid": "ThornswoodFurnitureMetalCage", "name": "Metal Cage", "base": "aa041:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "large", "value": 42, "weight": 10, "mid": 28},
    {"key": "longmetalcage", "item": "bf47c9", "recipe": "c1338e", "edid": "ThornswoodFurnitureLongMetalCage", "name": "Long Metal Cage", "base": "ce0ae:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "large", "value": 42, "weight": 10, "mid": 99},
    {"key": "doublemetalcage", "item": "91ed80", "recipe": "924abe", "edid": "ThornswoodFurnitureDoubleMetalCage", "name": "Double Metal Cage", "base": "ce0ad:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "large", "value": 42, "weight": 10, "mid": 99},
    {"key": "dwarvenbannerbar", "item": "bd3a43", "recipe": "9c75a9", "edid": "ThornswoodFurnitureDwarvenBannerBar", "name": "Dwarven Banner Bar", "base": "2652e:Dragonborn.esm", "type": "STAT", "category": "Metal pieces", "size": "large", "value": 42, "weight": 10},
    {"key": "readingroombannerbar", "item": "b74322", "recipe": "71a75f", "edid": "ThornswoodFurnitureReadingRoomBannerBar", "name": "Reading Room Banner Bar", "base": "264ee:Dragonborn.esm", "type": "STAT", "category": "Metal pieces", "size": "large", "value": 42, "weight": 10},
    {"key": "winterholdbannerpole", "item": "ccc928", "recipe": "cc9755", "edid": "ThornswoodFurnitureWinterholdBannerPole", "name": "Winterhold Banner Pole", "base": "10967c:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "small", "value": 14, "weight": 3},
    {"key": "bannerpost", "item": "71ff00", "recipe": "8c4ed4", "edid": "ThornswoodFurnitureBannerPost", "name": "Banner Post", "base": "1083d7:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "large", "value": 42, "weight": 10, "mid": 211},
    {"key": "bannerrod", "item": "7f80ae", "recipe": "80f441", "edid": "ThornswoodFurnitureBannerRod", "name": "Banner Rod", "base": "fedee:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "small", "value": 14, "weight": 3, "mid": 81},
    {"key": "dwarventrough", "item": "b59c5e", "recipe": "6382b1", "edid": "ThornswoodFurnitureDwarvenTrough", "name": "Dwarven Trough", "base": "68763:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "large", "value": 42, "weight": 10, "mid": 30},
    {"key": "worndwarventrough", "item": "a8bb29", "recipe": "834a12", "edid": "ThornswoodFurnitureWornDwarvenTrough", "name": "Worn Dwarven Trough", "base": "322b0:Dragonborn.esm", "type": "STAT", "category": "Metal pieces", "size": "large", "value": 42, "weight": 10, "mid": 30},
    {"key": "finewashbasin", "item": "99d519", "recipe": "b2a9d0", "edid": "ThornswoodFurnitureFineWashbasin", "name": "Fine Washbasin", "base": "c4bbe:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "small", "value": 14, "weight": 3, "mid": 38},
    {"key": "markarthmetalcage", "item": "bf143f", "recipe": "8f61f6", "edid": "ThornswoodFurnitureMarkarthMetalCage", "name": "Markarth Metal Cage", "base": "50d03:Skyrim.esm", "type": "STAT", "category": "Metal pieces", "size": "small", "value": 14, "weight": 3},
    {"key": "cookingstones", "item": "8628a1", "recipe": "d880fe", "edid": "ThornswoodFurnitureCookingStones", "name": "Cooking Stones", "base": "1018e2:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15},
    {"key": "dwarvenpedestal", "item": "802652", "recipe": "d5a742", "edid": "ThornswoodFurnitureDwarvenPedestal", "name": "Dwarven Pedestal", "base": "68762:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15, "mid": 44},
    {"key": "longdwarvenpedestal", "item": "a78efd", "recipe": "a66a48", "edid": "ThornswoodFurnitureLongDwarvenPedestal", "name": "Long Dwarven Pedestal", "base": "68764:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40, "mid": 30},
    {"key": "worndwarvenpedestal", "item": "9eebbf", "recipe": "cb7205", "edid": "ThornswoodFurnitureWornDwarvenPedestal", "name": "Worn Dwarven Pedestal", "base": "209c5:Dragonborn.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15},
    {"key": "longworndwarvenpedestal", "item": "d18f48", "recipe": "63c2ed", "edid": "ThornswoodFurnitureLongWornDwarvenPedestal", "name": "Long Worn Dwarven Pedestal", "base": "209c4:Dragonborn.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40},
    {"key": "plainworndwarvenpedestal", "item": "6a3a50", "recipe": "74bdb8", "edid": "ThornswoodFurniturePlainWornDwarvenPedestal", "name": "Plain Worn Dwarven Pedestal", "base": "209c3:Dragonborn.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40},
    {"key": "wideglazedpot", "item": "640320", "recipe": "bd30d4", "edid": "ThornswoodFurnitureWideGlazedPot", "name": "Wide Glazed Pot", "base": "c9f4e:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15, "mid": 29},
    {"key": "tallglazedpot", "item": "bf2ea7", "recipe": "7c6bb4", "edid": "ThornswoodFurnitureTallGlazedPot", "name": "Tall Glazed Pot", "base": "c9f51:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15, "mid": 44},
    {"key": "smallglazedpot", "item": "a660d8", "recipe": "bffa5a", "edid": "ThornswoodFurnitureSmallGlazedPot", "name": "Small Glazed Pot", "base": "cbf3c:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15, "mid": 24},
    {"key": "highmoonplanter", "item": "9c5962", "recipe": "761995", "edid": "ThornswoodFurnitureHighmoonPlanter", "name": "Highmoon Planter", "base": "2fd82:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15, "mid": 38},
    {"key": "solitudeplanter", "item": "639fdc", "recipe": "6f8968", "edid": "ThornswoodFurnitureSolitudePlanter", "name": "Solitude Planter", "base": "70d88:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15, "mid": 51},
    {"key": "largesolitudeplanter", "item": "d070cb", "recipe": "74105c", "edid": "ThornswoodFurnitureLargeSolitudePlanter", "name": "Large Solitude Planter", "base": "7f3a6:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40},
    {"key": "templeplanter", "item": "c78c6b", "recipe": "d2923f", "edid": "ThornswoodFurnitureTemplePlanter", "name": "Temple Planter", "base": "74edd:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40},
    {"key": "stoneblock1", "item": "a59326", "recipe": "d80c38", "edid": "ThornswoodFurnitureStoneBlock1", "name": "Stone Block 1", "base": "3e221:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15},
    {"key": "stoneblock2", "item": "d8985a", "recipe": "60a92c", "edid": "ThornswoodFurnitureStoneBlock2", "name": "Stone Block 2", "base": "3e222:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15},
    {"key": "stoneblock3", "item": "7d3e3a", "recipe": "793490", "edid": "ThornswoodFurnitureStoneBlock3", "name": "Stone Block 3", "base": "3e223:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15},
    {"key": "stoneblock4", "item": "96039b", "recipe": "7bb1cc", "edid": "ThornswoodFurnitureStoneBlock4", "name": "Stone Block 4", "base": "3e224:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15},
    {"key": "stoneblock5", "item": "74c97c", "recipe": "8e5805", "edid": "ThornswoodFurnitureStoneBlock5", "name": "Stone Block 5", "base": "3e225:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15},
    {"key": "stoneblock6", "item": "84c647", "recipe": "cbc7bc", "edid": "ThornswoodFurnitureStoneBlock6", "name": "Stone Block 6", "base": "3e226:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15},
    {"key": "soulcairnblock", "item": "a21d11", "recipe": "c7d74f", "edid": "ThornswoodFurnitureSoulCairnBlock", "name": "Soul Cairn Block", "base": "183ee:Dawnguard.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15, "mid": 25},
    {"key": "freestandingstonewall", "item": "b83119", "recipe": "a1c9c2", "edid": "ThornswoodFurnitureFreestandingStoneWall", "name": "Freestanding Stone Wall", "base": "3e1fb:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40, "mid": 148},
    {"key": "nightingalebasin", "item": "6a91e7", "recipe": "a312d6", "edid": "ThornswoodFurnitureNightingaleBasin", "name": "Nightingale Basin", "base": "fff4f:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40},
    {"key": "nordicbookpedestal", "item": "705e38", "recipe": "787e13", "edid": "ThornswoodFurnitureNordicBookPedestal", "name": "Nordic Book Pedestal", "base": "52570:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15, "mid": 52},
    {"key": "lownordicpot", "item": "90a8f0", "recipe": "616fc3", "edid": "ThornswoodFurnitureLowNordicPot", "name": "Low Nordic Pot", "base": "b1b70:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15},
    {"key": "widenordicpot", "item": "a12d57", "recipe": "664fac", "edid": "ThornswoodFurnitureWideNordicPot", "name": "Wide Nordic Pot", "base": "b1b71:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15, "mid": 31},
    {"key": "tallnordicpot", "item": "7baef5", "recipe": "94d2fc", "edid": "ThornswoodFurnitureTallNordicPot", "name": "Tall Nordic Pot", "base": "b1b72:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15, "mid": 40},
    {"key": "nordicpot", "item": "b5bad9", "recipe": "64ce5d", "edid": "ThornswoodFurnitureNordicPot", "name": "Nordic Pot", "base": "b1b73:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15, "mid": 36},
    {"key": "smallnordicpot", "item": "7369b4", "recipe": "cd893f", "edid": "ThornswoodFurnitureSmallNordicPot", "name": "Small Nordic Pot", "base": "b1b75:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15, "mid": 25},
    {"key": "slimnordicpot", "item": "a6b8d3", "recipe": "89e9d8", "edid": "ThornswoodFurnitureSlimNordicPot", "name": "Slim Nordic Pot", "base": "b1b74:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15, "mid": 32},
    {"key": "brokennordicurn", "item": "bfdccd", "recipe": "cc8679", "edid": "ThornswoodFurnitureBrokenNordicUrn", "name": "Broken Nordic Urn", "base": "b1b7c:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15, "mid": 40},
    {"key": "brokennordicurnlid", "item": "c450f0", "recipe": "b43009", "edid": "ThornswoodFurnitureBrokenNordicUrnLid", "name": "Broken Nordic Urn Lid", "base": "b1b7d:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15},
    {"key": "underforgebasin", "item": "940fcf", "recipe": "a8b75a", "edid": "ThornswoodFurnitureUnderforgeBasin", "name": "Underforge Basin", "base": "7ba22:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15, "mid": 59},
    {"key": "sunpedestal", "item": "8a6900", "recipe": "9a802e", "edid": "ThornswoodFurnitureSunPedestal", "name": "Sun Pedestal", "base": "1aaf1:Dawnguard.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40, "mid": 94},
    {"key": "crystalpedestal", "item": "d7745c", "recipe": "d21e63", "edid": "ThornswoodFurnitureCrystalPedestal", "name": "Crystal Pedestal", "base": "2dddf:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40, "mid": 160},
    {"key": "sarcophagus", "item": "737b32", "recipe": "99c8c6", "edid": "ThornswoodFurnitureSarcophagus", "name": "Sarcophagus", "base": "34ce1:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40, "mid": 31},
    {"key": "sarcophaguslid", "item": "b0fa60", "recipe": "85f28f", "edid": "ThornswoodFurnitureSarcophagusLid", "name": "Sarcophagus Lid", "base": "34ce3:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40},
    {"key": "standingsarcophagus1", "item": "bc1279", "recipe": "893cfd", "edid": "ThornswoodFurnitureStandingSarcophagus1", "name": "Standing Sarcophagus 1", "base": "6b111:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40, "mid": 122},
    {"key": "standingsarcophagus2", "item": "a45e76", "recipe": "874506", "edid": "ThornswoodFurnitureStandingSarcophagus2", "name": "Standing Sarcophagus 2", "base": "6bdcf:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40, "mid": 120},
    {"key": "standingsarcophagus3", "item": "cb6ee9", "recipe": "cfe2b0", "edid": "ThornswoodFurnitureStandingSarcophagus3", "name": "Standing Sarcophagus 3", "base": "6bdd1:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40, "mid": 115},
    {"key": "hollowstandingsarcophagus", "item": "8439da", "recipe": "792bcb", "edid": "ThornswoodFurnitureHollowStandingSarcophagus", "name": "Hollow Standing Sarcophagus", "base": "6bdd5:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40, "mid": 115},
    {"key": "riftenfirepit", "item": "d41731", "recipe": "c33ae8", "edid": "ThornswoodFurnitureRiftenFirePit", "name": "Riften Fire Pit", "base": "dfb41:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40},
    {"key": "highmoonfirepit", "item": "d2358d", "recipe": "baa818", "edid": "ThornswoodFurnitureHighmoonFirePit", "name": "Highmoon Fire Pit", "base": "2fdb2:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40},
    {"key": "windhelmfirepit", "item": "6a53f8", "recipe": "c69d91", "edid": "ThornswoodFurnitureWindhelmFirePit", "name": "Windhelm Fire Pit", "base": "c3d36:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15},
    {"key": "smallwindhelmfirepit", "item": "8a0f83", "recipe": "a8fe66", "edid": "ThornswoodFurnitureSmallWindhelmFirePit", "name": "Small Windhelm Fire Pit", "base": "c3d37:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "small", "value": 16, "weight": 15},
    {"key": "castlefirepit", "item": "b686ca", "recipe": "b61c7a", "edid": "ThornswoodFurnitureCastleFirePit", "name": "Castle Fire Pit", "base": "dcc1d:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40},
    {"key": "jorrvaskrfirepit", "item": "8e5e3e", "recipe": "be3bb4", "edid": "ThornswoodFurnitureJorrvaskrFirePit", "name": "Jorrvaskr Fire Pit", "base": "75d96:Skyrim.esm", "type": "STAT", "category": "Stone and pillars", "size": "large", "value": 100, "weight": 40, "mid": -26},
    {"key": "altarofmolagbal", "item": "cbe134", "recipe": "d55a7e", "edid": "ThornswoodFurnitureAltarOfMolagBal", "name": "Altar of Molag Bal", "base": "ec970:Skyrim.esm", "type": "FURN", "category": "Statues and shrines", "size": "large", "value": 270, "weight": 60, "mid": -44},
    {"key": "gargoyle", "item": "71f154", "recipe": "c003bc", "edid": "ThornswoodFurnitureGargoyle", "name": "Gargoyle", "base": "13b85:Dawnguard.esm", "type": "STAT", "category": "Statues and shrines", "size": "medium", "value": 170, "weight": 30, "mid": 53},
    {"key": "statueofauriel", "item": "7dbe94", "recipe": "6387ae", "edid": "ThornswoodFurnitureStatueOfAuriEl", "name": "Statue of Auri-El", "base": "169db:Dawnguard.esm", "type": "STAT", "category": "Statues and shrines", "size": "large", "value": 270, "weight": 60, "mid": 432},
    {"key": "dwarvencenturionbust", "item": "c5736a", "recipe": "a2c7b9", "edid": "ThornswoodFurnitureDwarvenCenturionBust", "name": "Dwarven Centurion Bust", "base": "264fd:Dragonborn.esm", "type": "STAT", "category": "Statues and shrines", "size": "medium", "value": 170, "weight": 30},
    {"key": "dwarvenspherebust", "item": "c19db0", "recipe": "84157b", "edid": "ThornswoodFurnitureDwarvenSphereBust", "name": "Dwarven Sphere Bust", "base": "264fb:Dragonborn.esm", "type": "STAT", "category": "Statues and shrines", "size": "medium", "value": 170, "weight": 30},
    {"key": "lowdwarvenspherebust", "item": "b2ff7c", "recipe": "66ef21", "edid": "ThornswoodFurnitureLowDwarvenSphereBust", "name": "Low Dwarven Sphere Bust", "base": "264fc:Dragonborn.esm", "type": "STAT", "category": "Statues and shrines", "size": "medium", "value": 170, "weight": 30},
    {"key": "statueofmalacath", "item": "c228d2", "recipe": "6d0754", "edid": "ThornswoodFurnitureStatueOfMalacath", "name": "Statue of Malacath", "base": "10a177:Skyrim.esm", "type": "STAT", "category": "Statues and shrines", "size": "large", "value": 270, "weight": 60, "mid": 119},
    {"key": "nordicdragonstatue", "item": "63d863", "recipe": "73553b", "edid": "ThornswoodFurnitureNordicDragonStatue", "name": "Nordic Dragon Statue", "base": "39df9:Skyrim.esm", "type": "STAT", "category": "Statues and shrines", "size": "large", "value": 270, "weight": 60, "mid": 271},
    {"key": "nordicdragonstatueturnedleft", "item": "733029", "recipe": "bc4b6e", "edid": "ThornswoodFurnitureNordicDragonStatueTurnedLeft", "name": "Nordic Dragon Statue Turned Left", "base": "39dfb:Skyrim.esm", "type": "STAT", "category": "Statues and shrines", "size": "large", "value": 270, "weight": 60, "mid": 222},
    {"key": "nordicdragonstatueturnedright", "item": "da3400", "recipe": "98a09d", "edid": "ThornswoodFurnitureNordicDragonStatueTurnedRight", "name": "Nordic Dragon Statue Turned Right", "base": "39dff:Skyrim.esm", "type": "STAT", "category": "Statues and shrines", "size": "large", "value": 270, "weight": 60, "mid": 222},
    {"key": "nordicaltar", "item": "c2acc7", "recipe": "855b12", "edid": "ThornswoodFurnitureNordicAltar", "name": "Nordic Altar", "base": "289da:Skyrim.esm", "type": "STAT", "category": "Statues and shrines", "size": "large", "value": 270, "weight": 60},
    {"key": "shrineofmolagbal", "item": "948a05", "recipe": "895df0", "edid": "ThornswoodFurnitureShrineOfMolagBal", "name": "Shrine of Molag Bal", "base": "19d7d:Dawnguard.esm", "type": "STAT", "category": "Statues and shrines", "size": "large", "value": 270, "weight": 60, "mid": 146},
    {"key": "hallofvalorstatue", "item": "608340", "recipe": "be3852", "edid": "ThornswoodFurnitureHallOfValorStatue", "name": "Hall of Valor Statue", "base": "9a787:Skyrim.esm", "type": "STAT", "category": "Statues and shrines", "size": "large", "value": 270, "weight": 60},
    {"key": "statueofdibella", "item": "79c430", "recipe": "cd2037", "edid": "ThornswoodFurnitureStatueOfDibella", "name": "Statue of Dibella", "base": "8f965:Skyrim.esm", "type": "STAT", "category": "Statues and shrines", "size": "large", "value": 270, "weight": 60, "mid": 121},
    {"key": "flowerofdibella", "item": "cbbd02", "recipe": "a6048f", "edid": "ThornswoodFurnitureFlowerOfDibella", "name": "Flower of Dibella", "base": "92de5:Skyrim.esm", "type": "STAT", "category": "Statues and shrines", "size": "small", "value": 78, "weight": 15},
    {"key": "statueofmara", "item": "b939a7", "recipe": "c47a69", "edid": "ThornswoodFurnitureStatueOfMara", "name": "Statue of Mara", "base": "e3fc7:Skyrim.esm", "type": "STAT", "category": "Statues and shrines", "size": "large", "value": 270, "weight": 60, "mid": 112},
    {"key": "statueoftalos", "item": "9e132f", "recipe": "9ead11", "edid": "ThornswoodFurnitureStatueOfTalos", "name": "Statue of Talos", "base": "91712:Skyrim.esm", "type": "STAT", "category": "Statues and shrines", "size": "large", "value": 270, "weight": 60, "mid": 132},
    {"key": "baseoftalossstatue", "item": "8eeb53", "recipe": "96e0eb", "edid": "ThornswoodFurnitureBaseOfTalossStatue", "name": "Base of Talos's Statue", "base": "5af27:Skyrim.esm", "type": "STAT", "category": "Statues and shrines", "size": "large", "value": 270, "weight": 60, "mid": 34},
    {"key": "statueofvaermina", "item": "d73550", "recipe": "8bb4cc", "edid": "ThornswoodFurnitureStatueOfVaermina", "name": "Statue of Vaermina", "base": "aa93d:Skyrim.esm", "type": "STAT", "category": "Statues and shrines", "size": "large", "value": 270, "weight": 60, "mid": 100},
    {"key": "windhelmwallstatue", "item": "6ab2a9", "recipe": "c12e27", "edid": "ThornswoodFurnitureWindhelmWallStatue", "name": "Windhelm Wall Statue", "base": "df12e:Skyrim.esm", "type": "STAT", "category": "Statues and shrines", "size": "large", "value": 270, "weight": 60},
    {"key": "vampirehallfireplace", "item": "6fb764", "recipe": "8b451f", "edid": "ThornswoodFurnitureVampireHallFireplace", "name": "Vampire Hall Fireplace", "base": "16083:Dawnguard.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 339},
    {"key": "hearthlogs", "item": "cc23f8", "recipe": "b4fcda", "edid": "ThornswoodFurnitureHearthLogs", "name": "Hearth Logs", "base": "35f45:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40},
    {"key": "unlithearthlogs", "item": "8e77a3", "recipe": "aa1475", "edid": "ThornswoodFurnitureUnlitHearthLogs", "name": "Unlit Hearth Logs", "base": "35f4d:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40},
    {"key": "farmwell", "item": "7c62ed", "recipe": "aada12", "edid": "ThornswoodFurnitureFarmWell", "name": "Farm Well", "base": "ef326:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 95},
    {"key": "fishdryingrack", "item": "99f73c", "recipe": "cc86da", "edid": "ThornswoodFurnitureFishDryingRack", "name": "Fish Drying Rack", "base": "1769a:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 105},
    {"key": "widefishdryingrack", "item": "a3cddd", "recipe": "b76b1b", "edid": "ThornswoodFurnitureWideFishDryingRack", "name": "Wide Fish Drying Rack", "base": "a56fd:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 104},
    {"key": "handcart", "item": "c55d88", "recipe": "93f888", "edid": "ThornswoodFurnitureHandcart", "name": "Handcart", "base": "1c0c0:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40},
    {"key": "tippedhandcart", "item": "aa0a8b", "recipe": "85d96f", "edid": "ThornswoodFurnitureTippedHandcart", "name": "Tipped Handcart", "base": "1c0c5:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40},
    {"key": "stonecart", "item": "ae4d8b", "recipe": "969043", "edid": "ThornswoodFurnitureStoneCart", "name": "Stone Cart", "base": "36692:Dragonborn.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 49},
    {"key": "haybale", "item": "8b2bfb", "recipe": "adaa26", "edid": "ThornswoodFurnitureHayBale", "name": "Hay Bale", "base": "5b198:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 44},
    {"key": "haymound", "item": "a4d10f", "recipe": "6dd132", "edid": "ThornswoodFurnitureHayMound", "name": "Hay Mound", "base": "19b13:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40},
    {"key": "flathaymound", "item": "909f04", "recipe": "8c6c99", "edid": "ThornswoodFurnitureFlatHayMound", "name": "Flat Hay Mound", "base": "3103a:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40},
    {"key": "largehaymound", "item": "c8d422", "recipe": "7993f0", "edid": "ThornswoodFurnitureLargeHayMound", "name": "Large Hay Mound", "base": "31038:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 20},
    {"key": "scatteredhay1", "item": "c9329e", "recipe": "76c5b9", "edid": "ThornswoodFurnitureScatteredHay1", "name": "Scattered Hay 1", "base": "19b15:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40},
    {"key": "scatteredhay2", "item": "b2da98", "recipe": "daa27e", "edid": "ThornswoodFurnitureScatteredHay2", "name": "Scattered Hay 2", "base": "19b16:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40},
    {"key": "scatteredhay3", "item": "ac08b3", "recipe": "b1a94e", "edid": "ThornswoodFurnitureScatteredHay3", "name": "Scattered Hay 3", "base": "19b17:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40},
    {"key": "scatteredhay4", "item": "b02994", "recipe": "c9299b", "edid": "ThornswoodFurnitureScatteredHay4", "name": "Scattered Hay 4", "base": "19b18:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40},
    {"key": "scatteredhay5", "item": "61db55", "recipe": "7c85b3", "edid": "ThornswoodFurnitureScatteredHay5", "name": "Scattered Hay 5", "base": "19b19:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40},
    {"key": "scatteredhay6", "item": "97fcea", "recipe": "b509c7", "edid": "ThornswoodFurnitureScatteredHay6", "name": "Scattered Hay 6", "base": "19b1a:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40},
    {"key": "imperialfireplace", "item": "9c0bb1", "recipe": "66f099", "edid": "ThornswoodFurnitureImperialFireplace", "name": "Imperial Fireplace", "base": "59ed6:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 426},
    {"key": "riftenfireplace", "item": "8c0f10", "recipe": "bdec8c", "edid": "ThornswoodFurnitureRiftenFireplace", "name": "Riften Fireplace", "base": "bec2c:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 256},
    {"key": "tallriftenfireplace", "item": "d853ac", "recipe": "8397c2", "edid": "ThornswoodFurnitureTallRiftenFireplace", "name": "Tall Riften Fireplace", "base": "bf880:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 383},
    {"key": "solitudefireplacestack", "item": "70dd5a", "recipe": "6142b6", "edid": "ThornswoodFurnitureSolitudeFireplaceStack", "name": "Solitude Fireplace Stack", "base": "d6d0e:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 34},
    {"key": "solitudefireplace", "item": "c9d40f", "recipe": "b9fcfd", "edid": "ThornswoodFurnitureSolitudeFireplace", "name": "Solitude Fireplace", "base": "e0e95:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 128},
    {"key": "largesolitudefireplace", "item": "a856be", "recipe": "693e35", "edid": "ThornswoodFurnitureLargeSolitudeFireplace", "name": "Large Solitude Fireplace", "base": "dd47a:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 301},
    {"key": "windhelmfireplace", "item": "d151af", "recipe": "a1730f", "edid": "ThornswoodFurnitureWindhelmFireplace", "name": "Windhelm Fireplace", "base": "c0c6e:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 360},
    {"key": "largewindhelmfireplace", "item": "a38d5e", "recipe": "8c7c7d", "edid": "ThornswoodFurnitureLargeWindhelmFireplace", "name": "Large Windhelm Fireplace", "base": "cb93b:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 466},
    {"key": "windhelmcastlefireplace", "item": "a9c63c", "recipe": "7c3fe4", "edid": "ThornswoodFurnitureWindhelmCastleFireplace", "name": "Windhelm Castle Fireplace", "base": "c0f03:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 184},
    {"key": "homesteadfireplace", "item": "741f56", "recipe": "606be2", "edid": "ThornswoodFurnitureHomesteadFireplace", "name": "Homestead Fireplace", "base": "317a:HearthFires.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 512},
    {"key": "markarthmarketstall", "item": "999d15", "recipe": "bb9300", "edid": "ThornswoodFurnitureMarkarthMarketStall", "name": "Markarth Market Stall", "base": "4739e:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 39},
    {"key": "solitudemarketstall", "item": "6633eb", "recipe": "c58d43", "edid": "ThornswoodFurnitureSolitudeMarketStall", "name": "Solitude Market Stall", "base": "64b87:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 39},
    {"key": "solitudestallawning", "item": "75c8ae", "recipe": "a4432a", "edid": "ThornswoodFurnitureSolitudeStallAwning", "name": "Solitude Stall Awning", "base": "64be8:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 156},
    {"key": "greatdwarvenshelfbase", "item": "aede30", "recipe": "d09e4d", "edid": "ThornswoodFurnitureGreatDwarvenShelfBase", "name": "Great Dwarven Shelf Base", "base": "f6d7a:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": -63},
    {"key": "greatdwarvenshelfmiddle", "item": "c26e5a", "recipe": "bf4f2b", "edid": "ThornswoodFurnitureGreatDwarvenShelfMiddle", "name": "Great Dwarven Shelf Middle", "base": "f6d79:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": -62},
    {"key": "greatdwarvenshelftop", "item": "b775b8", "recipe": "b535fe", "edid": "ThornswoodFurnitureGreatDwarvenShelfTop", "name": "Great Dwarven Shelf Top", "base": "f6d78:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": -36},
    {"key": "oldarmourworkbench", "item": "b2051b", "recipe": "715390", "edid": "ThornswoodFurnitureOldArmourWorkbench", "name": "Old Armour Workbench", "base": "1bcc3:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 34},
    {"key": "wovenfence", "item": "b14eef", "recipe": "b053fb", "edid": "ThornswoodFurnitureWovenFence", "name": "Woven Fence", "base": "8a6:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 54},
    {"key": "shortwovenfence", "item": "c8a3f1", "recipe": "8ffe80", "edid": "ThornswoodFurnitureShortWovenFence", "name": "Short Woven Fence", "base": "8a7:Skyrim.esm", "type": "STAT", "category": "Large odds and ends", "value": 188, "weight": 40, "mid": 52},
    {"key": "largefishtank", "item": "896cb5", "recipe": "90104a", "edid": "ThornswoodFurnitureLargeFishTank", "name": "Large Fish Tank", "base": "d6c:ccBGSSSE001-Fish.esm", "type": "STAT", "category": "Large odds and ends", "inputs": [["306c:HearthFires.esm", 25], ["3043:HearthFires.esm", 10], ["5ace4:Skyrim.esm", 4]], "value": 193, "weight": 40, "mid": 66},
    {"key": "smallfishtank", "item": "66fc63", "recipe": "60163d", "edid": "ThornswoodFurnitureSmallFishTank", "name": "Small Fish Tank", "base": "d6d:ccBGSSSE001-Fish.esm", "type": "STAT", "category": "Large odds and ends", "inputs": [["306c:HearthFires.esm", 12], ["3043:HearthFires.esm", 5], ["5ace4:Skyrim.esm", 2]], "value": 94, "weight": 20, "mid": 61},
    {"key": "woodworkingbench", "item": "d2a00e", "recipe": "c22abe", "edid": "ThornswoodFurnitureWoodworkingBench", "name": "Woodworking Bench", "base": "154e2:Thornswood-Content.esp", "type": "FURN", "category": "Crafting stations", "maker": "Woodwright", "inputs": [["6f993:Skyrim.esm", 60], ["5ace4:Skyrim.esm", 30], ["5ace5:Skyrim.esm", 15], ["800e4:Skyrim.esm", 10]], "value": 840, "weight": 60},
    {"key": "dawnguardbench", "item": "6f603c", "recipe": "733094", "edid": "ThornswoodFurnitureDawnguardBench", "name": "Dawnguard Bench", "base": "f812:Dawnguard.esm", "type": "FURN", "category": "Crafting stations", "maker": "Woodwright", "inputs": [["6f993:Skyrim.esm", 50], ["5ace4:Skyrim.esm", 30], ["5ace5:Skyrim.esm", 15], ["db5d2:Skyrim.esm", 10]], "value": 860, "weight": 60},
    {"key": "writingdesk", "item": "b63590", "recipe": "6c8fbc", "edid": "ThornswoodFurnitureWritingDesk", "name": "Writing Desk", "base": "24001:Thornswood-Content.esp", "type": "FURN", "category": "Crafting stations", "maker": "Woodwright", "inputs": [["6f993:Skyrim.esm", 40], ["5ace4:Skyrim.esm", 15], ["db5d2:Skyrim.esm", 10], ["5ad9e:Skyrim.esm", 5]], "value": 905, "weight": 60, "mid": 28},
    {"key": "tanningrack", "item": "d3507b", "recipe": "bd286e", "edid": "ThornswoodFurnitureTanningRack", "name": "Tanning Rack", "base": "727a1:Skyrim.esm", "type": "FURN", "category": "Crafting stations", "maker": "Liverywright", "inputs": [["6f993:Skyrim.esm", 40], ["db5d2:Skyrim.esm", 20], ["800e4:Skyrim.esm", 20], ["5ace4:Skyrim.esm", 10]], "value": 530, "weight": 60, "mid": 43},
    {"key": "loom", "item": "b80f20", "recipe": "729eb5", "edid": "ThornswoodFurnitureLoom", "name": "Loom", "base": "801:MoreCraftableEquipment.esp", "type": "FURN", "category": "Crafting stations", "maker": "Liverywright", "inputs": [["6f993:Skyrim.esm", 50], ["5ace4:Skyrim.esm", 20], ["800e4:Skyrim.esm", 20], ["34cd6:Skyrim.esm", 10]], "value": 460, "weight": 60},
    {"key": "forge", "item": "ba07a0", "recipe": "9360e6", "edid": "ThornswoodFurnitureForge", "name": "Forge", "base": "cae0b:Skyrim.esm", "type": "FURN", "category": "Crafting stations", "maker": "Platewright", "inputs": [["71cf3:Skyrim.esm", 60], ["5ace4:Skyrim.esm", 40], ["5ace5:Skyrim.esm", 20], ["306c:HearthFires.esm", 30], ["6f993:Skyrim.esm", 20]], "value": 1050, "weight": 60, "mid": 111},
    {"key": "anvil", "item": "b68461", "recipe": "988d4d", "edid": "ThornswoodFurnitureAnvil", "name": "Anvil", "base": "1a2ad:Skyrim.esm", "type": "FURN", "category": "Crafting stations", "maker": "Platewright", "inputs": [["5ace4:Skyrim.esm", 50], ["5ace5:Skyrim.esm", 25], ["5ad93:Skyrim.esm", 10]], "value": 1250, "weight": 60},
    {"key": "smelter", "item": "9e6f78", "recipe": "d776c2", "edid": "ThornswoodFurnitureSmelter", "name": "Smelter", "base": "9c6ce:Skyrim.esm", "type": "FURN", "category": "Crafting stations", "maker": "Platewright", "inputs": [["71cf3:Skyrim.esm", 80], ["306c:HearthFires.esm", 40], ["5ace4:Skyrim.esm", 30], ["6f993:Skyrim.esm", 20]], "value": 670, "weight": 60, "mid": 110},
    {"key": "grindstone", "item": "b9a8ab", "recipe": "8bc4f4", "edid": "ThornswoodFurnitureGrindstone", "name": "Grindstone", "base": "6e9c2:Skyrim.esm", "type": "FURN", "category": "Crafting stations", "maker": "Platewright", "inputs": [["306c:HearthFires.esm", 30], ["5ace4:Skyrim.esm", 15], ["6f993:Skyrim.esm", 10]], "decorationOnly": true, "value": 305, "weight": 60, "mid": 47},
    {"key": "armourworkbench", "item": "d08a0f", "recipe": "992935", "edid": "ThornswoodFurnitureArmourWorkbench", "name": "Armour Workbench", "base": "d932f:Skyrim.esm", "type": "FURN", "category": "Crafting stations", "maker": "Platewright", "inputs": [["6f993:Skyrim.esm", 40], ["5ace4:Skyrim.esm", 30], ["5ace5:Skyrim.esm", 15], ["db5d2:Skyrim.esm", 10]], "decorationOnly": true, "value": 810, "weight": 60},
    {"key": "oven", "item": "8cbc39", "recipe": "6ee2b9", "edid": "ThornswoodFurnitureOven", "name": "Oven", "base": "283f:HearthFires.esm", "type": "FURN", "category": "Crafting stations", "maker": "Hearthcook", "inputs": [["306c:HearthFires.esm", 60], ["3043:HearthFires.esm", 30], ["5ace4:Skyrim.esm", 20], ["6f993:Skyrim.esm", 20]], "value": 660, "weight": 60, "mid": 39},
    {"key": "cookpot", "item": "6ba586", "recipe": "9ee6db", "edid": "ThornswoodFurnitureCookpot", "name": "Cookpot", "base": "1010b3:Skyrim.esm", "type": "FURN", "category": "Crafting stations", "maker": "Hearthcook", "inputs": [["5ace4:Skyrim.esm", 30], ["5ace5:Skyrim.esm", 15], ["6f993:Skyrim.esm", 20], ["306c:HearthFires.esm", 10]], "value": 660, "weight": 60, "mid": 30},
    {"key": "grainmill", "item": "9eea51", "recipe": "760a31", "edid": "ThornswoodFurnitureGrainMill", "name": "Grain Mill", "base": "9c6df:Skyrim.esm", "type": "FURN", "category": "Crafting stations", "maker": "Hearthcook", "inputs": [["306c:HearthFires.esm", 60], ["6f993:Skyrim.esm", 40], ["5ace4:Skyrim.esm", 20], ["5ace5:Skyrim.esm", 10]], "value": 840, "weight": 60, "mid": 94},
    {"key": "alchemylab", "item": "847fc5", "recipe": "a6b2e7", "edid": "ThornswoodFurnitureAlchemyLab", "name": "Alchemy Lab", "base": "bad0c:Skyrim.esm", "type": "FURN", "category": "Crafting stations", "maker": "Physicker", "inputs": [["5ace4:Skyrim.esm", 30], ["5ace5:Skyrim.esm", 15], ["5ada1:Skyrim.esm", 10], ["6f993:Skyrim.esm", 20]], "value": 1610, "weight": 60, "mid": 39},
    {"key": "arcaneenchanter", "item": "9b4c10", "recipe": "ce399a", "edid": "ThornswoodFurnitureArcaneEnchanter", "name": "Arcane Enchanter", "base": "bad0d:Skyrim.esm", "type": "FURN", "category": "Crafting stations", "maker": "Wardweaver", "inputs": [["6f993:Skyrim.esm", 40], ["5ace4:Skyrim.esm", 20], ["5ace3:Skyrim.esm", 10], ["5ad9e:Skyrim.esm", 10], ["2e4fc:Skyrim.esm", 3]], "value": 2440, "weight": 60, "mid": 66},
    {"key": "staffenchanter", "item": "8e6a07", "recipe": "938f47", "edid": "ThornswoodFurnitureStaffEnchanter", "name": "Staff Enchanter", "base": "17736:Dragonborn.esm", "type": "FURN", "category": "Crafting stations", "maker": "Bladebinder", "inputs": [["306c:HearthFires.esm", 30], ["5ace4:Skyrim.esm", 20], ["5ad9e:Skyrim.esm", 10], ["5ace3:Skyrim.esm", 10], ["2e4fc:Skyrim.esm", 3]], "value": 2390, "weight": 60, "mid": 82},
    {"key": "charcoalkiln", "item": "8cf602", "recipe": "a49644", "edid": "ThornswoodFurnitureCharcoalKiln", "name": "Charcoal Kiln", "base": "1547e:Thornswood-Content.esp", "type": "FURN", "category": "Crafting stations", "maker": "Charburner", "inputs": [["306c:HearthFires.esm", 60], ["3043:HearthFires.esm", 30], ["5ace4:Skyrim.esm", 20], ["6f993:Skyrim.esm", 20]], "value": 660, "weight": 60, "mid": 110}
  ]
},
"merchant-traders.json":{
  "version": 1,
  "count": 60,
  "byRef": {
    "177da:Dragonborn.esm": {
      "name": "Enchanter",
      "role": "Enchanter",
      "hold": "Solstheim",
      "bookHold": "ravenrock",
      "locationName": "Tel Mithryn",
      "cell": "17787:Dragonborn.esm",
      "world": null,
      "pos": [
        102.66351318359375,
        1159.6314697265625,
        -8.091889381408691
      ]
    },
    "1828f:Dragonborn.esm": {
      "name": "Smith",
      "role": "Smith",
      "hold": "Solstheim",
      "bookHold": "ravenrock",
      "locationName": "Raven Rock",
      "cell": "17ec4:Dragonborn.esm",
      "world": null,
      "pos": [
        -663.4784545898438,
        -301.1336669921875,
        0.0
      ]
    },
    "18291:Dragonborn.esm": {
      "name": "Cook",
      "role": "Cook",
      "hold": "Solstheim",
      "bookHold": "ravenrock",
      "locationName": "Raven Rock",
      "cell": "17ec0:Dragonborn.esm",
      "world": null,
      "pos": [
        -39.04017639160156,
        -178.24331665039062,
        0.0
      ]
    },
    "18293:Dragonborn.esm": {
      "name": "Woodworker",
      "role": "Woodworker",
      "hold": "Solstheim",
      "bookHold": "ravenrock",
      "locationName": "Raven Rock",
      "cell": "17ebf:Dragonborn.esm",
      "world": null,
      "pos": [
        -149.79263305664062,
        -146.8022918701172,
        0.0
      ]
    },
    "182a2:Dragonborn.esm": {
      "name": "Alchemist",
      "role": "Alchemist",
      "hold": "Solstheim",
      "bookHold": "ravenrock",
      "locationName": "Raven Rock",
      "cell": "18277:Dragonborn.esm",
      "world": null,
      "pos": [
        -3.5353641510009766,
        232.098876953125,
        0.0
      ]
    },
    "18fc0:Dragonborn.esm": {
      "name": "Tailor",
      "role": "Tailor",
      "hold": "Solstheim",
      "bookHold": "ravenrock",
      "locationName": "Skaal Village",
      "cell": "18f4a:Dragonborn.esm",
      "world": null,
      "pos": [
        -472.4573669433594,
        846.078857421875,
        40.82240295410156
      ]
    },
    "19819:Skyrim.esm": {
      "name": "Tailor",
      "role": "Tailor",
      "hold": "Falkreath",
      "bookHold": "falkreath",
      "locationName": "Falkreath",
      "cell": "13a72:Skyrim.esm",
      "world": null,
      "pos": [
        -956.6340942382812,
        40.37268829345703,
        0.0
      ]
    },
    "1981e:Skyrim.esm": {
      "name": "Woodworker",
      "role": "Woodworker",
      "hold": "Falkreath",
      "bookHold": "falkreath",
      "locationName": "Falkreath",
      "cell": "13a76:Skyrim.esm",
      "world": null,
      "pos": [
        -1219.1793212890625,
        -180.9888458251953,
        -0.1077728271484375
      ]
    },
    "19820:Skyrim.esm": {
      "name": "Enchanter",
      "role": "Enchanter",
      "hold": "Falkreath",
      "bookHold": "falkreath",
      "locationName": "Falkreath",
      "cell": "13a71:Skyrim.esm",
      "world": null,
      "pos": [
        -1780.5196533203125,
        -213.12753295898438,
        0.0
      ]
    },
    "198a0:Skyrim.esm": {
      "name": "Cook",
      "role": "Cook",
      "hold": "Haafingar",
      "bookHold": "solitude",
      "locationName": "Solitude",
      "cell": "16a0e:Skyrim.esm",
      "world": null,
      "pos": [
        -204.85626220703125,
        -453.2304382324219,
        0.0
      ]
    },
    "198ac:Skyrim.esm": {
      "name": "Tailor",
      "role": "Tailor",
      "hold": "Haafingar",
      "bookHold": "solitude",
      "locationName": "Solitude",
      "cell": "16a0f:Skyrim.esm",
      "world": null,
      "pos": [
        21.030447006225586,
        -535.8790283203125,
        0.0
      ]
    },
    "198b1:Skyrim.esm": {
      "name": "Woodworker",
      "role": "Woodworker",
      "hold": "Haafingar",
      "bookHold": "solitude",
      "locationName": "Solitude",
      "cell": "169fe:Skyrim.esm",
      "world": null,
      "pos": [
        -247.2842254638672,
        -1140.2867431640625,
        1.52587890625e-05
      ]
    },
    "198c5:Skyrim.esm": {
      "name": "Enchanter",
      "role": "Enchanter",
      "hold": "Haafingar",
      "bookHold": "solitude",
      "locationName": "Solitude",
      "cell": "16a04:Skyrim.esm",
      "world": null,
      "pos": [
        -1115.4222412109375,
        1085.11181640625,
        576.4193725585938
      ]
    },
    "198d2:Skyrim.esm": {
      "name": "Alchemist",
      "role": "Alchemist",
      "hold": "Haafingar",
      "bookHold": "solitude",
      "locationName": "Solitude",
      "cell": "16a11:Skyrim.esm",
      "world": null,
      "pos": [
        21.52102279663086,
        -248.43890380859375,
        0.0
      ]
    },
    "198d8:Skyrim.esm": {
      "name": "Smith",
      "role": "Smith",
      "hold": "Haafingar",
      "bookHold": "solitude",
      "locationName": "Solitude",
      "cell": "16a10:Skyrim.esm",
      "world": null,
      "pos": [
        -277.358154296875,
        -1007.031494140625,
        3.814697265625e-06
      ]
    },
    "198ea:Skyrim.esm": {
      "name": "Tailor",
      "role": "Tailor",
      "hold": "the Reach",
      "bookHold": "markarth",
      "locationName": "Markarth",
      "cell": "16dff:Skyrim.esm",
      "world": null,
      "pos": [
        439.7211608886719,
        2819.8076171875,
        0.0
      ]
    },
    "198eb:Skyrim.esm": {
      "name": "Woodworker",
      "role": "Woodworker",
      "hold": "the Reach",
      "bookHold": "markarth",
      "locationName": "Markarth",
      "cell": "16dff:Skyrim.esm",
      "world": null,
      "pos": [
        -351.8253479003906,
        2705.2294921875,
        2.836996078491211
      ]
    },
    "198f7:Skyrim.esm": {
      "name": "Alchemist",
      "role": "Alchemist",
      "hold": "the Reach",
      "bookHold": "markarth",
      "locationName": "Markarth",
      "cell": "16df6:Skyrim.esm",
      "world": null,
      "pos": [
        -166.40286254882812,
        1063.5419921875,
        -112.0
      ]
    },
    "19906:Skyrim.esm": {
      "name": "Smith",
      "role": "Smith",
      "hold": "the Reach",
      "bookHold": "markarth",
      "locationName": "Markarth",
      "cell": "16df2:Skyrim.esm",
      "world": null,
      "pos": [
        519.8775634765625,
        2151.841064453125,
        6911.1318359375
      ]
    },
    "19908:Skyrim.esm": {
      "name": "Enchanter",
      "role": "Enchanter",
      "hold": "the Reach",
      "bookHold": "markarth",
      "locationName": "Markarth",
      "cell": "16df2:Skyrim.esm",
      "world": null,
      "pos": [
        -5168.5185546875,
        -167.9541778564453,
        6635.326171875
      ]
    },
    "1990a:Skyrim.esm": {
      "name": "Cook",
      "role": "Cook",
      "hold": "the Reach",
      "bookHold": "markarth",
      "locationName": "Markarth",
      "cell": "16df2:Skyrim.esm",
      "world": null,
      "pos": [
        -4416.0,
        1952.0,
        6896.0
      ]
    },
    "19dd0:Skyrim.esm": {
      "name": "Woodworker",
      "role": "Woodworker",
      "hold": "the Rift",
      "bookHold": "riften",
      "locationName": "Riften",
      "cell": "16bd9:Skyrim.esm",
      "world": null,
      "pos": [
        -42.64916229248047,
        -54.30506896972656,
        64.0
      ]
    },
    "19df0:Skyrim.esm": {
      "name": "Enchanter",
      "role": "Enchanter",
      "hold": "the Rift",
      "bookHold": "riften",
      "locationName": "Riften",
      "cell": "16bd2:Skyrim.esm",
      "world": null,
      "pos": [
        -1226.40966796875,
        1024.047119140625,
        128.0
      ]
    },
    "19df1:Skyrim.esm": {
      "name": "Smith",
      "role": "Smith",
      "hold": "the Rift",
      "bookHold": "riften",
      "locationName": "Riften",
      "cell": "53081:Skyrim.esm",
      "world": null,
      "pos": [
        -181.75938415527344,
        -184.0110321044922,
        64.0
      ]
    },
    "19dfb:Skyrim.esm": {
      "name": "Alchemist",
      "role": "Alchemist",
      "hold": "the Rift",
      "bookHold": "riften",
      "locationName": "Riften",
      "cell": "16bce:Skyrim.esm",
      "world": null,
      "pos": [
        0.0,
        784.0,
        112.0
      ]
    },
    "19e14:Skyrim.esm": {
      "name": "Cook",
      "role": "Cook",
      "hold": "the Rift",
      "bookHold": "riften",
      "locationName": "Riften",
      "cell": "9ccde:Skyrim.esm",
      "world": null,
      "pos": [
        2084.01806640625,
        2835.379638671875,
        176.0
      ]
    },
    "1a66d:Skyrim.esm": {
      "name": "Alchemist",
      "role": "Alchemist",
      "hold": "Whiterun",
      "bookHold": "whiterun",
      "locationName": "Whiterun",
      "cell": "165b6:Skyrim.esm",
      "world": null,
      "pos": [
        -520.0,
        -248.0,
        64.0
      ]
    },
    "1a66e:Skyrim.esm": {
      "name": "Cook",
      "role": "Cook",
      "hold": "Whiterun",
      "bookHold": "whiterun",
      "locationName": "Whiterun",
      "cell": "1605e:Skyrim.esm",
      "world": null,
      "pos": [
        336.0,
        -416.0,
        64.0
      ]
    },
    "1a672:Skyrim.esm": {
      "name": "Enchanter",
      "role": "Enchanter",
      "hold": "Whiterun",
      "bookHold": "whiterun",
      "locationName": "Whiterun",
      "cell": "165b3:Skyrim.esm",
      "world": null,
      "pos": [
        119.512451171875,
        -23.152530670166016,
        69.51840209960938
      ]
    },
    "1a67c:Skyrim.esm": {
      "name": "Smith",
      "role": "Smith",
      "hold": "Whiterun",
      "bookHold": "whiterun",
      "locationName": "Whiterun",
      "cell": "1db4e:Skyrim.esm",
      "world": null,
      "pos": [
        -16.0,
        128.0,
        64.0
      ]
    },
    "1a681:Skyrim.esm": {
      "name": "Woodworker",
      "role": "Woodworker",
      "hold": "Whiterun",
      "bookHold": "whiterun",
      "locationName": "Whiterun",
      "cell": "165b7:Skyrim.esm",
      "world": null,
      "pos": [
        -16.498863220214844,
        -1200.2633056640625,
        80.0
      ]
    },
    "1a684:Skyrim.esm": {
      "name": "Tailor",
      "role": "Tailor",
      "hold": "Whiterun",
      "bookHold": "whiterun",
      "locationName": "Whiterun",
      "cell": "165b2:Skyrim.esm",
      "world": null,
      "pos": [
        -800.0,
        -320.0,
        320.0
      ]
    },
    "1a6b5:Skyrim.esm": {
      "name": "Alchemist",
      "role": "Alchemist",
      "hold": "the Pale",
      "bookHold": "dawnstar",
      "locationName": "Dawnstar",
      "cell": "13a86:Skyrim.esm",
      "world": null,
      "pos": [
        1088.7137451171875,
        -91.87908172607422,
        2.565845489501953
      ]
    },
    "1a6bd:Skyrim.esm": {
      "name": "Woodworker",
      "role": "Woodworker",
      "hold": "the Pale",
      "bookHold": "dawnstar",
      "locationName": "Dawnstar",
      "cell": "13a84:Skyrim.esm",
      "world": null,
      "pos": [
        1059.6475830078125,
        -685.9676513671875,
        272.0
      ]
    },
    "1a6be:Skyrim.esm": {
      "name": "Smith",
      "role": "Smith",
      "hold": "the Pale",
      "bookHold": "dawnstar",
      "locationName": "Dawnstar",
      "cell": "13a83:Skyrim.esm",
      "world": null,
      "pos": [
        909.4266357421875,
        18.256004333496094,
        272.0
      ]
    },
    "1a6bf:Skyrim.esm": {
      "name": "Tailor",
      "role": "Tailor",
      "hold": "the Pale",
      "bookHold": "dawnstar",
      "locationName": "Dawnstar",
      "cell": "13a83:Skyrim.esm",
      "world": null,
      "pos": [
        822.4622192382812,
        18.16551971435547,
        272.0
      ]
    },
    "1a6c3:Skyrim.esm": {
      "name": "Enchanter",
      "role": "Enchanter",
      "hold": "the Pale",
      "bookHold": "dawnstar",
      "locationName": "Dawnstar",
      "cell": "13a80:Skyrim.esm",
      "world": null,
      "pos": [
        -776.2161865234375,
        1119.9918212890625,
        0.0
      ]
    },
    "1a6c8:Skyrim.esm": {
      "name": "Cook",
      "role": "Cook",
      "hold": "the Pale",
      "bookHold": "dawnstar",
      "locationName": "Dawnstar",
      "cell": "13a7f:Skyrim.esm",
      "world": null,
      "pos": [
        776.2649536132812,
        -141.60394287109375,
        0.5329856872558594
      ]
    },
    "1aa5e:Skyrim.esm": {
      "name": "Enchanter",
      "role": "Enchanter",
      "hold": "Hjaalmarch",
      "bookHold": "morthal",
      "locationName": "Morthal",
      "cell": "138d0:Skyrim.esm",
      "world": null,
      "pos": [
        693.3634643554688,
        28.15774154663086,
        272.34967041015625
      ]
    },
    "1aa60:Skyrim.esm": {
      "name": "Woodworker",
      "role": "Woodworker",
      "hold": "Hjaalmarch",
      "bookHold": "morthal",
      "locationName": "Morthal",
      "cell": "138cf:Skyrim.esm",
      "world": null,
      "pos": [
        766.6536865234375,
        -157.17758178710938,
        272.0
      ]
    },
    "1aa61:Skyrim.esm": {
      "name": "Alchemist",
      "role": "Alchemist",
      "hold": "Hjaalmarch",
      "bookHold": "morthal",
      "locationName": "Morthal",
      "cell": "138cf:Skyrim.esm",
      "world": null,
      "pos": [
        860.4638671875,
        -160.4937744140625,
        272.0
      ]
    },
    "1aa62:Skyrim.esm": {
      "name": "Cook",
      "role": "Cook",
      "hold": "Hjaalmarch",
      "bookHold": "morthal",
      "locationName": "Morthal",
      "cell": "138ce:Skyrim.esm",
      "world": null,
      "pos": [
        794.4549560546875,
        -143.3380584716797,
        10.95335578918457
      ]
    },
    "1aa65:Skyrim.esm": {
      "name": "Smith",
      "role": "Smith",
      "hold": "Hjaalmarch",
      "bookHold": "morthal",
      "locationName": "Morthal",
      "cell": "138cd:Skyrim.esm",
      "world": null,
      "pos": [
        1011.3145751953125,
        -188.5603485107422,
        272.0
      ]
    },
    "1aa6b:Skyrim.esm": {
      "name": "Tailor",
      "role": "Tailor",
      "hold": "Hjaalmarch",
      "bookHold": "morthal",
      "locationName": "Morthal",
      "cell": "138ca:Skyrim.esm",
      "world": null,
      "pos": [
        561.6044921875,
        -102.49917602539062,
        272.0
      ]
    },
    "1b115:Skyrim.esm": {
      "name": "Alchemist",
      "role": "Alchemist",
      "hold": "Eastmarch",
      "bookHold": "windhelm",
      "locationName": "Windhelm",
      "cell": "1678c:Skyrim.esm",
      "world": null,
      "pos": [
        1587.1324462890625,
        -4987.16552734375,
        72.77753448486328
      ]
    },
    "1b11a:Skyrim.esm": {
      "name": "Cook",
      "role": "Cook",
      "hold": "Eastmarch",
      "bookHold": "windhelm",
      "locationName": "Windhelm",
      "cell": "16789:Skyrim.esm",
      "world": null,
      "pos": [
        -432.0,
        -3872.0,
        320.0
      ]
    },
    "1b123:Skyrim.esm": {
      "name": "Woodworker",
      "role": "Woodworker",
      "hold": "Eastmarch",
      "bookHold": "windhelm",
      "locationName": "Windhelm",
      "cell": "16782:Skyrim.esm",
      "world": null,
      "pos": [
        -1072.8953857421875,
        -1134.9822998046875,
        -128.0
      ]
    },
    "1b124:Skyrim.esm": {
      "name": "Tailor",
      "role": "Tailor",
      "hold": "Eastmarch",
      "bookHold": "windhelm",
      "locationName": "Windhelm",
      "cell": "16781:Skyrim.esm",
      "world": null,
      "pos": [
        -2954.65576171875,
        356.79949951171875,
        -448.0
      ]
    },
    "1b132:Skyrim.esm": {
      "name": "Enchanter",
      "role": "Enchanter",
      "hold": "Eastmarch",
      "bookHold": "windhelm",
      "locationName": "Windhelm",
      "cell": "1677c:Skyrim.esm",
      "world": null,
      "pos": [
        -2832.0,
        -2752.0,
        64.0
      ]
    },
    "1b135:Skyrim.esm": {
      "name": "Smith",
      "role": "Smith",
      "hold": "Eastmarch",
      "bookHold": "windhelm",
      "locationName": "Windhelm",
      "cell": "7d033:Skyrim.esm",
      "world": null,
      "pos": [
        1312.3782958984375,
        -5028.5703125,
        58.14128494262695
      ]
    },
    "1c18c:Skyrim.esm": {
      "name": "Smith",
      "role": "Smith",
      "hold": "Winterhold",
      "bookHold": "winterhold",
      "locationName": "Winterhold",
      "cell": "13813:Skyrim.esm",
      "world": null,
      "pos": [
        -1035.252197265625,
        -131.28944396972656,
        10.275467872619629
      ]
    },
    "1c18d:Skyrim.esm": {
      "name": "Cook",
      "role": "Cook",
      "hold": "Winterhold",
      "bookHold": "winterhold",
      "locationName": "Winterhold",
      "cell": "13814:Skyrim.esm",
      "world": null,
      "pos": [
        1470.461181640625,
        17.313034057617188,
        6.103515625e-05
      ]
    },
    "1c18e:Skyrim.esm": {
      "name": "Tailor",
      "role": "Tailor",
      "hold": "Winterhold",
      "bookHold": "winterhold",
      "locationName": "Winterhold",
      "cell": "13814:Skyrim.esm",
      "world": null,
      "pos": [
        1986.1158447265625,
        -209.83944702148438,
        3.4332275390625e-05
      ]
    },
    "1c190:Skyrim.esm": {
      "name": "Woodworker",
      "role": "Woodworker",
      "hold": "Winterhold",
      "bookHold": "winterhold",
      "locationName": "Winterhold",
      "cell": "13812:Skyrim.esm",
      "world": null,
      "pos": [
        -1342.5081787109375,
        -84.75286865234375,
        -3.814697265625e-06
      ]
    },
    "1c1aa:Skyrim.esm": {
      "name": "Alchemist",
      "role": "Alchemist",
      "hold": "Winterhold",
      "bookHold": "winterhold",
      "locationName": "Winterhold College",
      "cell": "cab91:Skyrim.esm",
      "world": null,
      "pos": [
        413.85235595703125,
        348.97003173828125,
        2.288818359375e-05
      ]
    },
    "1e7d6:Skyrim.esm": {
      "name": "Enchanter",
      "role": "Enchanter",
      "hold": "Winterhold",
      "bookHold": "winterhold",
      "locationName": "Winterhold",
      "cell": "13814:Skyrim.esm",
      "world": null,
      "pos": [
        1944.821533203125,
        696.4560546875,
        7.62939453125e-06
      ]
    },
    "3a198:Skyrim.esm": {
      "name": "Cook",
      "role": "Cook",
      "hold": "Falkreath",
      "bookHold": "falkreath",
      "locationName": "Falkreath",
      "cell": "3a184:Skyrim.esm",
      "world": null,
      "pos": [
        -348.84991455078125,
        -99.87165832519531,
        0.0
      ]
    },
    "3a19b:Skyrim.esm": {
      "name": "Alchemist",
      "role": "Alchemist",
      "hold": "Falkreath",
      "bookHold": "falkreath",
      "locationName": "Falkreath",
      "cell": "3a183:Skyrim.esm",
      "world": null,
      "pos": [
        -630.467041015625,
        23.01331329345703,
        0.5730171203613281
      ]
    },
    "3a19f:Skyrim.esm": {
      "name": "Smith",
      "role": "Smith",
      "hold": "Falkreath",
      "bookHold": "falkreath",
      "locationName": "Falkreath",
      "cell": "13a73:Skyrim.esm",
      "world": null,
      "pos": [
        1587.974609375,
        132.00314331054688,
        240.0
      ]
    },
    "4e0b3:Skyrim.esm": {
      "name": "Tailor",
      "role": "Tailor",
      "hold": "the Rift",
      "bookHold": "riften",
      "locationName": "Riften",
      "cell": "16bd4:Skyrim.esm",
      "world": null,
      "pos": [
        126.46509552001953,
        396.2760009765625,
        64.0
      ]
    }
  }
},
"mod-settings.json":{
  "version": 1,
  "about": [
    "Mod settings, set by the server for everybody (#9209). Staff settings, naming nobody.",
    "Nobody, staff included, opens a mod settings menu or changes these in the game (Patrick, 16 December 2026).",
    "values: a setting's name, from MOD_GLOBALS in game/gamemode/mod-settings.ts, and the number every character gets. A name that is not there, or a value that is not a plain number, is dropped and logged.",
    "A setting not named here is the mod's own default.",
    "After a change, run node scripts/dev/Build-StaffData.js, which carries this file inside gamemode.js (the server has no game/data beside it, #2873), commit both and deploy the gamemode. Everybody in the world gets the new values within a few seconds of the gamemode loading."
  ],
  "values": {}
},
"own-rooms.json":{
 "version": 1,
 "about": "Rooms of Thornswood's own, each a copy of one of Skyrim's with its walls, its light and its walkable ground, built into Thornswood-Content.esp by scripts/mods/own_rooms.py. Nobody who stands in the original stands in the copy, and nobody owns anything in it. first is where a room's form ids start, on a slot counted down from 5fc000, away from the dungeon tier copies that count up. doors gives every load door of the original the door it leads to here: another room's door, by its key, or a door of ways. leave takes a thing of the original out, with why. ways are the doors that lead in from places Skyrim already has: the door's form id, which its key works out to, its base, where it stands, and where somebody who comes back out of it stands. event is the world event a way in opens with, when the word of that event it waits for, and shut what it says until then; also are the events that come after, which it opens with at once; a way out always opens (game/gamemode/own-rooms.ts).",
 "rooms": [
  {
   "key": "falkreath-hall",
   "name": "Falkreath Hall of the Dead",
   "editorId": "ThornswoodFalkreathHall",
   "source": "165aa:Skyrim.esm",
   "cell": "5fc000:Thornswood-Content.esp",
   "first": "5fc000",
   "place": "13a71:Skyrim.esm",
   "doors": {
    "16689:Skyrim.esm": {"key": "hall-up", "to": "temple-hatch"},
    "94bd9:Skyrim.esm": {"key": "hall-down", "to": "catacombs-front"}
   },
   "leave": []
  },
  {
   "key": "falkreath-catacombs",
   "name": "Falkreath Catacombs",
   "editorId": "ThornswoodFalkreathCatacombs",
   "source": "dd216:Skyrim.esm",
   "cell": "5f8000:Thornswood-Content.esp",
   "first": "5f8000",
   "place": "13a71:Skyrim.esm",
   "doors": {
    "dd429:Skyrim.esm": {"key": "catacombs-front", "to": "hall-down"},
    "dd259:Skyrim.esm": {"key": "catacombs-back", "to": "crypt-hatch"}
   },
   "leave": []
  }
 ],
 "ways": [
  {
   "key": "temple-hatch",
   "ref": "70ea70:Thornswood-Content.esp",
   "to": "hall-up",
   "event": "falkreath-cleansing",
   "also": ["falkreath-lich-king"],
   "base": "10de06:Skyrim.esm",
   "cell": "13a71:Skyrim.esm",
   "pos": [-1307, -164, 2],
   "turn": 0,
   "stand": [-1385, -164, 0],
   "face": 270,
   "why": "the temple of Arkay is Falkreath's Hall of the Dead too, and has no room under it"
  },
  {
   "key": "crypt-hatch",
   "ref": "d26e4a:Thornswood-Content.esp",
   "to": "catacombs-back",
   "event": "falkreath-cleansing",
   "also": ["falkreath-lich-king"],
   "when": "crypt-way",
   "shut": "A slab among the graves with a ring in it. It will not lift, and there are bread crumbs all around it.",
   "base": "10de06:Skyrim.esm",
   "world": "3c:Skyrim.esm",
   "pos": [-35620, -84705, -3452],
   "turn": 0,
   "stand": [-35540, -84792, -3450],
   "face": 135,
   "why": "among the graves behind the temple: the first hidden way in"
  },
  {
   "key": "forest-hatch",
   "ref": "80877d:Thornswood-Content.esp",
   "to": "inn-hatch",
   "event": "falkreath-cleansing",
   "also": ["falkreath-lich-king"],
   "when": "forest-way",
   "shut": "A hatch under the leaves. The ring turns and nothing gives. Somebody who knows these woods may know the trick of it.",
   "base": "10de06:Skyrim.esm",
   "world": "3c:Skyrim.esm",
   "pos": [-38601, -90870, -3250],
   "turn": 0,
   "stand": [-38601, -90780, -3255],
   "face": 0,
   "why": "in the forest southwest of the town: the second hidden way in"
  },
  {
   "key": "inn-hatch",
   "ref": "d6ab9f:Thornswood-Content.esp",
   "to": "forest-hatch",
   "event": "falkreath-cleansing",
   "also": ["falkreath-lich-king"],
   "when": "forest-way",
   "shut": "The hatch will not lift from this side either.",
   "base": "10de06:Skyrim.esm",
   "cell": "3a184:Skyrim.esm",
   "pos": [-427, -312, 2],
   "turn": 0,
   "stand": [-440, -225, 0],
   "face": 0,
   "why": "behind the inn's bar"
  },
  {
   "key": "siege-way",
   "ref": "b0996a:Thornswood-Content.esp",
   "to": "siege-back",
   "event": "markarth-siege",
   "when": "way-known",
   "shut": "A slab under the brush, and it will not lift. Somebody who works out here may know the trick of it.",
   "base": "10de06:Skyrim.esm",
   "world": "3c:Skyrim.esm",
   "pos": [-172759, 7733, -3406],
   "turn": 0,
   "stand": [-172855, 7685, -3374],
   "face": 270,
   "why": "behind Markarth's stables, among the rocks: the hidden way in"
  },
  {
   "key": "siege-back",
   "ref": "6413df:Thornswood-Content.esp",
   "to": "siege-way",
   "event": "markarth-siege",
   "when": "way-known",
   "shut": "The slab will not lift from this side either.",
   "base": "10de06:Skyrim.esm",
   "cell": "23fd4:Skyrim.esm",
   "pos": [1203, 3365, 248],
   "turn": 0,
   "stand": [1299, 3413, 240],
   "face": 90,
   "why": "in the tunnel of Markarth's Hall of the Dead"
  }
 ]
},
"pets.json":{
  "version": 1,
  "about": [
    "Pets (#8109, docs/systems/pets.md). Staff data, naming nobody. Patrick, 6 Dec 2026: no NPC followers, but pets, found and tamed in a few tier 4 and tier 5 dungeons under set conditions.",
    "kinds: what can be tamed. base is the creature record it is made from (Special Edition records only, never a uniquely named one). eats is how many pieces of its food taming takes, any mix of the food listed; each food is an item and the name the panel says.",
    "dens: where a stray waits. place is a place in dungeon-tiers.json, tier the tier of it that offers the den (4 or 5), room the room as Skyrim has it (one of the place's cells), pos and rot the spot in that room. A tier the place has as it stands is that room; a higher tier is its copy of the room.",
    "restMinutes: how long a den stays empty after its stray is tamed or dies. backMinutes: how long a pet that died takes to come back to its owner.",
    "After a change, run node scripts/dev/Build-StaffData.js, which carries this file inside gamemode.js, commit both and deploy the gamemode. It takes effect at the next start or gamemode reload."
  ],
  "restMinutes": 360,
  "backMinutes": 30,
  "kinds": {
    "dog": {
      "name": "Dog",
      "base": "23a92:Skyrim.esm",
      "eats": 3,
      "food": [
        ["65c99:Skyrim.esm", "Raw Beef"],
        ["669a2:Skyrim.esm", "Venison"],
        ["65c9c:Skyrim.esm", "Horse Meat"],
        ["65c9e:Skyrim.esm", "Raw Rabbit Leg"],
        ["f2011:Skyrim.esm", "Chicken Breast"],
        ["65c9d:Skyrim.esm", "Pheasant Breast"]
      ]
    },
    "husky": {
      "name": "Husky",
      "base": "cef3:Dawnguard.esm",
      "eats": 3,
      "food": [
        ["65c99:Skyrim.esm", "Raw Beef"],
        ["669a2:Skyrim.esm", "Venison"],
        ["65c9c:Skyrim.esm", "Horse Meat"],
        ["65c9b:Skyrim.esm", "Horker Meat"],
        ["669a4:Skyrim.esm", "Mammoth Snout"]
      ]
    },
    "wolf": {
      "name": "Wolf",
      "base": "23abe:Skyrim.esm",
      "eats": 5,
      "food": [
        ["65c99:Skyrim.esm", "Raw Beef"],
        ["669a2:Skyrim.esm", "Venison"],
        ["65c9c:Skyrim.esm", "Horse Meat"],
        ["65c9e:Skyrim.esm", "Raw Rabbit Leg"],
        ["669a4:Skyrim.esm", "Mammoth Snout"]
      ]
    }
  },
  "dens": [
    {
      "key": "bleak-falls-dog",
      "place": "Bleak Falls Barrow",
      "tier": 4,
      "room": "371de:Skyrim.esm",
      "from": "the spot of the kept Draugr 1d219:Skyrim.esm, deepest in the sanctum",
      "pos": [1208.54, -10974.39, -2660.88],
      "rot": [0, 0, 107.14],
      "kind": "dog"
    },
    {
      "key": "labyrinthian-husky",
      "place": "Labyrinthian",
      "tier": 5,
      "room": "91872:Skyrim.esm",
      "from": "the spot of the switched-off Fire Spirit f82bd:Skyrim.esm",
      "pos": [1141.16, 5352.99, 117.23],
      "rot": [0, 0, 258.54],
      "kind": "husky"
    },
    {
      "key": "ysgramors-tomb-wolf",
      "place": "Ysgramor's Tomb",
      "tier": 5,
      "room": "15254:Skyrim.esm",
      "from": "the spot of the switched-off Wolf Spirit f608d:Skyrim.esm, by Ysgramor's own chamber",
      "pos": [973.57, -1070.99, -1600.61],
      "rot": [0, 0, 182.38],
      "kind": "wolf"
    }
  ]
},
"property-word.json":{
 "_about": "Word to a property holder when their door's lock is picked or their deed is presented (#2680). Staff data: change the numbers here, never in gamemode.js. Minutes and days are real time. A key that is missing or the wrong type keeps the default in the property block's WORD_DEFAULTS, and the server log says which.",
 "pick": {
  "on": true,
  "delayMinutes": 20,
  "describe": true,
  "samePickerMinutes": 360
 },
 "deed": {
  "on": true,
  "delayMinutes": 10,
  "describe": true
 },
 "bundle": true,
 "perHolderPerDay": 6,
 "maxPending": 20,
 "keepDays": 14,
 "everySeconds": 30
},
"quest-givers.json":{
  "about": "People who stand somewhere to give a quest and trade nothing (#9578, docs/systems/quests.md, The Army's lieutenant). Quest givers are the Merchant's Guild's traders, except the ones the designer wrote into a dungeon of their own, who stand where the designer put them and can't be killed (Patrick, 27 Dec 2026, docs/DECIDED.md). A row's key is its editor id, which its form id is worked out from (scripts/mods/content_ids.py), so a key is never changed once it is on main. person is one of dungeon-people.json's, pos is on the ground of its cell and angle the way it faces, in degrees from north. scripts/mods/Add-ContentRecords.py places them, scripts/dev/Build-NpcPopulation.py keeps them, and game/merchant-trading.js opens their work.",
  "givers": {
    "ThornswoodGiverWhiteRiver": {
      "ref": "9b6a02:Thornswood-Content.esp", "person": "ThornswoodArmyLieutenant", "base": "ace4a6:Thornswood-Content.esp",
      "name": "Army Lieutenant", "role": "Army", "place": "White River Watch", "hold": "Whiterun",
      "cell": "9616:Skyrim.esm", "world": "3c:Skyrim.esm", "pos": [38848, -11840, -3986], "angle": 262
    }
  }
},
"thalmor-patrols.json":{
  "version": 1,
  "about": [
    "Thalmor patrols (#1390, docs/systems/thalmor.md). Staff settings, naming nobody.",
    "on: whether any patrol is out at all. Off until staff turn it on.",
    "most: the most roads with a patrol in the province at once (the page says 3).",
    "stageMost: a cap for a world stage, by its id in war-stages.json, e.g. {\"peace\": 1}. With no stage, or none for the current one, most holds.",
    "returnMinutes: how long a dead member takes to come back at its point. leash: how far one strays from its point.",
    "tier: the difficulty tier the members fight at, or null for none.",
    "roads: one patrol each. A road is refused if it is not in Tamriel, has fewer than 2 or more than 4 points, or a point is near a walled town.",
    "Each point is one member, made from the base at the same place in bases. A road may set its own returnMinutes and leash.",
    "After a change, run node scripts/dev/Build-StaffData.js, which carries this file inside gamemode.js (the server has no game/data beside it, #2873), commit both and deploy the gamemode. It takes effect at the next start or gamemode reload. A road turned off loses its members then."
  ],
  "on": false,
  "most": 3,
  "stageMost": {},
  "returnMinutes": 45,
  "leash": 1536,
  "tier": null,
  "roads": [
    {
      "id": "pale",
      "name": "the Pale road",
      "on": true,
      "world": "3c:Skyrim.esm",
      "from": "where Immersive Patrols II stood its Justiciars in the Pale (that mod left the collection on 20 Dec 2026, #9569); the members are Skyrim's own Thalmor Soldier and Thalmor Wizard",
      "bases": [
        "a845f:Skyrim.esm",
        "a845f:Skyrim.esm",
        "a845f:Skyrim.esm",
        "a8460:Skyrim.esm"
      ],
      "points": [
        [
          42204.65,
          61535.45,
          -7697.89
        ],
        [
          42792.77,
          58992.17,
          -7899.64
        ],
        [
          42415.52,
          60846.96,
          -7642.09
        ],
        [
          41325.44,
          59586.77,
          -7582.31
        ]
      ]
    },
    {
      "id": "haafingar",
      "name": "the Haafingar road",
      "on": true,
      "world": "3c:Skyrim.esm",
      "from": "where Immersive Patrols II stood its Justiciars in Haafingar (that mod left the collection on 20 Dec 2026, #9569); the members are Skyrim's own Thalmor Soldier and Thalmor Wizard",
      "bases": [
        "a845f:Skyrim.esm",
        "a845f:Skyrim.esm",
        "a845f:Skyrim.esm",
        "a8460:Skyrim.esm"
      ],
      "points": [
        [
          -96155.64,
          90703.16,
          -10613
        ],
        [
          -96411.34,
          90665.63,
          -10628.01
        ],
        [
          -96272.46,
          90564.34,
          -10628.63
        ],
        [
          -96112.45,
          90458.13,
          -10628.67
        ]
      ]
    },
    {
      "id": "hjaalmarch",
      "name": "the Hjaalmarch road",
      "on": true,
      "world": "3c:Skyrim.esm",
      "from": "where Immersive Patrols II stood its Justiciars in Hjaalmarch (that mod left the collection on 20 Dec 2026, #9569); the members are Skyrim's own Thalmor Soldier and Thalmor Wizard",
      "bases": [
        "a845f:Skyrim.esm",
        "a845f:Skyrim.esm",
        "a845f:Skyrim.esm",
        "a8460:Skyrim.esm"
      ],
      "points": [
        [
          -54940.8,
          60060.26,
          -13541.87
        ],
        [
          -55096.18,
          60241.4,
          -13532.52
        ],
        [
          -55182.89,
          60086.05,
          -13502.88
        ],
        [
          -55383.89,
          60339.38,
          -13504.62
        ]
      ]
    }
  ]
},
"world-events.json":{
 "version": 1,
 "about": "World events staff switch on and off on the Events tab of Staff World (#9721, #9722), one at a time or every one at once. Every event starts off, on Main and on Dev. While one is on, its groups stand at their points and its buildings and held cities cannot be claimed; switched off, its members are taken out of the world and the locks lift. A member killed stays gone until the event is switched off and on again. A held city's own people die when it is taken and stay dead when it is freed. Points were measured from Skyrim's own records (docs/systems/world-events.md says how). game/gamemode/world-events.ts reads this file and says how.",
 "events": [
  {
   "id": "undead-uprising",
   "name": "The undead uprising",
   "about": "The remnants of the First Undead Uprising gather at the doors of Skyrim's dungeons in Hjaalmarch, west Whiterun hold, on the Pale and Winterhold border and in Falkreath hold, as Patrick's map shows them. A killed one is gone for the run.",
   "leash": 1024,
   "tier": 2,
   "bodyMinutes": 5,
   "groups": [
    {
     "id": "movarths-lair",
     "name": "Movarth's Lair (Hjaalmarch)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Movarth's Lair by its door 15de9:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       -31376.8,
       77289.1,
       -13680.6
      ],
      [
       -31696.8,
       77289.1,
       -13680.6
      ],
      [
       -31536.8,
       77449.1,
       -13680.6
      ],
      [
       -31536.8,
       77129.1,
       -13680.6
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm",
      "551b0:Skyrim.esm"
     ]
    },
    {
     "id": "dead-mens-respite",
     "name": "Dead Men's Respite (Hjaalmarch)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Dead Men's Respite by its door 62ed6:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       -67104.0,
       54400.0,
       -10520.0
      ],
      [
       -67424.0,
       54400.0,
       -10520.0
      ],
      [
       -67264.0,
       54560.0,
       -10520.0
      ],
      [
       -67264.0,
       54240.0,
       -10520.0
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm",
      "38922:Skyrim.esm"
     ]
    },
    {
     "id": "ustengrav",
     "name": "Ustengrav (Hjaalmarch)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Ustengrav by its door 15d7b:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       -22669.3,
       87983.8,
       -13732.8
      ],
      [
       -22989.3,
       87983.8,
       -13732.8
      ],
      [
       -22829.3,
       88143.8,
       -13732.8
      ],
      [
       -22829.3,
       87823.8,
       -13732.8
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm",
      "551b9:Skyrim.esm"
     ]
    },
    {
     "id": "mzinchaleft",
     "name": "Mzinchaleft (Hjaalmarch)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Mzinchaleft by its door 15e51:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       5224.7,
       85783.6,
       -12836.2
      ],
      [
       4904.7,
       85783.6,
       -12836.2
      ],
      [
       5064.7,
       85943.6,
       -12836.2
      ],
      [
       5064.7,
       85623.6,
       -12836.2
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm",
      "551b0:Skyrim.esm"
     ]
    },
    {
     "id": "folgunthur",
     "name": "Folgunthur (Hjaalmarch)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Folgunthur by its door 15dc9:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       -47890.9,
       92159.9,
       -13335.1
      ],
      [
       -48210.9,
       92159.9,
       -13335.1
      ],
      [
       -48050.9,
       92319.9,
       -13335.1
      ],
      [
       -48050.9,
       91999.9,
       -13335.1
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm",
      "38922:Skyrim.esm"
     ]
    },
    {
     "id": "broken-fang-cave",
     "name": "Broken Fang Cave (west Whiterun hold)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Broken Fang Cave by its door 15d6d:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       -50999.6,
       -15236.7,
       -5668.2
      ],
      [
       -51319.6,
       -15236.7,
       -5668.2
      ],
      [
       -51159.6,
       -15076.7,
       -5668.2
      ],
      [
       -51159.6,
       -15396.7,
       -5668.2
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm",
      "551b9:Skyrim.esm"
     ]
    },
    {
     "id": "rannveigs-fast",
     "name": "Rannveig's Fast (west Whiterun hold)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Rannveig's Fast by its door 15e71:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       -45086.1,
       27098.9,
       -4094.1
      ],
      [
       -45406.1,
       27098.9,
       -4094.1
      ],
      [
       -45246.1,
       27258.9,
       -4094.1
      ],
      [
       -45246.1,
       26938.9,
       -4094.1
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm",
      "551b0:Skyrim.esm"
     ]
    },
    {
     "id": "dustmans-cairn",
     "name": "Dustman's Cairn (west Whiterun hold)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Dustman's Cairn by its door f5b80:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       -16979.0,
       18297.0,
       -6580.0
      ],
      [
       -17299.0,
       18297.0,
       -6580.0
      ],
      [
       -17139.0,
       18457.0,
       -6580.0
      ],
      [
       -17139.0,
       18137.0,
       -6580.0
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm",
      "38922:Skyrim.esm"
     ]
    },
    {
     "id": "serpents-bluff",
     "name": "Serpent's Bluff Redoubt (west Whiterun hold)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Serpent's Bluff Redoubt by its door 5ce60:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       -98583.4,
       -5502.8,
       1435.4
      ],
      [
       -98903.4,
       -5502.8,
       1435.4
      ],
      [
       -98743.4,
       -5342.8,
       1435.4
      ],
      [
       -98743.4,
       -5662.8,
       1435.4
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm",
      "551b9:Skyrim.esm"
     ]
    },
    {
     "id": "moldering-ruins",
     "name": "Moldering Ruins (west Whiterun hold)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Moldering Ruins by its door 2801:Dawnguard.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       -101662.1,
       4868.2,
       175.9
      ],
      [
       -101982.1,
       4868.2,
       175.9
      ],
      [
       -101822.1,
       5028.2,
       175.9
      ],
      [
       -101822.1,
       4708.2,
       175.9
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm",
      "551b0:Skyrim.esm"
     ]
    },
    {
     "id": "yngvild",
     "name": "Yngvild (the Pale and Winterhold border)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Yngvild by its door 15edc:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       57997.1,
       116712.1,
       -12086.7
      ],
      [
       57677.1,
       116712.1,
       -12086.7
      ],
      [
       57837.1,
       116872.1,
       -12086.7
      ],
      [
       57837.1,
       116552.1,
       -12086.7
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm",
      "38922:Skyrim.esm"
     ]
    },
    {
     "id": "hobs-fall-cave",
     "name": "Hob's Fall Cave (the Pale and Winterhold border)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Hob's Fall Cave by its door 15e09:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       68779.5,
       96097.0,
       -12120.0
      ],
      [
       68459.5,
       96097.0,
       -12120.0
      ],
      [
       68619.5,
       96257.0,
       -12120.0
      ],
      [
       68619.5,
       95937.0,
       -12120.0
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm",
      "551b9:Skyrim.esm"
     ]
    },
    {
     "id": "ironbind-barrow",
     "name": "Ironbind Barrow (the Pale and Winterhold border)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Ironbind Barrow by its door 3ed72:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       71790.3,
       57765.1,
       -3771.5
      ],
      [
       71470.3,
       57765.1,
       -3771.5
      ],
      [
       71630.3,
       57925.1,
       -3771.5
      ],
      [
       71630.3,
       57605.1,
       -3771.5
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm",
      "551b0:Skyrim.esm"
     ]
    },
    {
     "id": "silverdrift-lair",
     "name": "Silverdrift Lair (the Pale and Winterhold border)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Silverdrift Lair by its door 15ea2:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       59337.1,
       54983.0,
       -7819.6
      ],
      [
       59017.1,
       54983.0,
       -7819.6
      ],
      [
       59177.1,
       55143.0,
       -7819.6
      ],
      [
       59177.1,
       54823.0,
       -7819.6
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm",
      "38922:Skyrim.esm"
     ]
    },
    {
     "id": "saarthal",
     "name": "Saarthal (the Pale and Winterhold border)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Saarthal by its door 15e82:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       92162.2,
       92059.1,
       -12727.7
      ],
      [
       91842.2,
       92059.1,
       -12727.7
      ],
      [
       92002.2,
       92219.1,
       -12727.7
      ],
      [
       92002.2,
       91899.1,
       -12727.7
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm",
      "551b9:Skyrim.esm"
     ]
    },
    {
     "id": "halldirs-cairn",
     "name": "Halldir's Cairn (Falkreath hold)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Halldir's Cairn by its door 15dfd:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       -42888.4,
       -96300.2,
       37.2
      ],
      [
       -43208.4,
       -96300.2,
       37.2
      ],
      [
       -43048.4,
       -96140.2,
       37.2
      ],
      [
       -43048.4,
       -96460.2,
       37.2
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm",
      "551b0:Skyrim.esm"
     ]
    },
    {
     "id": "shriekwind-bastion",
     "name": "Shriekwind Bastion (Falkreath hold)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Shriekwind Bastion by its door a8128:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       -27491.9,
       -72299.1,
       1203.7
      ],
      [
       -27811.9,
       -72299.1,
       1203.7
      ],
      [
       -27651.9,
       -72139.1,
       1203.7
      ],
      [
       -27651.9,
       -72459.1,
       1203.7
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm",
      "38922:Skyrim.esm"
     ]
    },
    {
     "id": "ilinaltas-deep",
     "name": "Ilinalta's Deep (Falkreath hold)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Ilinalta's Deep by its door 15e11:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       -30942.6,
       -49247.3,
       728.9
      ],
      [
       -31262.6,
       -49247.3,
       728.9
      ],
      [
       -31102.6,
       -49087.3,
       728.9
      ],
      [
       -31102.6,
       -49407.3,
       728.9
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm",
      "551b9:Skyrim.esm"
     ]
    },
    {
     "id": "bloodlet-throne",
     "name": "Bloodlet Throne (Falkreath hold)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Bloodlet Throne by its door 16eb1:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       714.3,
       -110495.6,
       15432.0
      ],
      [
       394.3,
       -110495.6,
       15432.0
      ],
      [
       554.3,
       -110335.6,
       15432.0
      ],
      [
       554.3,
       -110655.6,
       15432.0
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm",
      "551b0:Skyrim.esm"
     ]
    },
    {
     "id": "north-skybound-watch",
     "name": "Skybound Watch (Falkreath hold)",
     "world": "3c:Skyrim.esm",
     "from": "four points round where the game puts anybody leaving Skybound Watch by its door 49056:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up",
     "points": [
      [
       32424.9,
       -59613.0,
       12646.7
      ],
      [
       32104.9,
       -59613.0,
       12646.7
      ],
      [
       32264.9,
       -59453.0,
       12646.7
      ],
      [
       32264.9,
       -59773.0,
       12646.7
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm",
      "38922:Skyrim.esm"
     ]
    }
   ],
   "locks": {
    "buildings": [],
    "holds": []
   }
  },
  {
   "id": "undead-dungeon-doors",
   "name": "The undead at the dungeon doors",
   "about": "The dead walk out of Skyrim's other crypts and lairs: a few stand outside every dungeon Skyrim marks as a draugr crypt, a dragon priest's, vampire's or warlock's lair. A killed one is gone for the run.",
   "leash": 1024,
   "tier": 2,
   "bodyMinutes": 5,
   "groups": [
    {
     "id": "angarvunde",
     "name": "Angarvunde",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Angarvunde by its door 15d50:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDraugrCrypt",
     "points": [
      [
       113163.6,
       -97577.5,
       13673.6
      ],
      [
       112923.6,
       -97438.9,
       13673.6
      ],
      [
       112923.6,
       -97716.1,
       13673.6
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "ansilvund",
     "name": "Ansilvund",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Ansilvund by its door 15d54:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeWarlockLair",
     "points": [
      [
       174783.6,
       -35167.4,
       17.4
      ],
      [
       174543.6,
       -35028.8,
       17.4
      ],
      [
       174543.6,
       -35306.0,
       17.4
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "bleak-falls-barrow",
     "name": "Bleak Falls Barrow",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Bleak Falls Barrow by its door 15da5:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDraugrCrypt",
     "points": [
      [
       -2806.2,
       -43330.7,
       6189.1
      ],
      [
       -3046.2,
       -43192.1,
       6189.1
      ],
      [
       -3046.2,
       -43469.3,
       6189.1
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "boulderfall-cave",
     "name": "Boulderfall Cave",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Boulderfall Cave by its door f52c2:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeWarlockLair",
     "points": [
      [
       145759.6,
       -68599.1,
       10857.3
      ],
      [
       145519.6,
       -68460.5,
       10857.3
      ],
      [
       145519.6,
       -68737.7,
       10857.3
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "brittleshin-pass",
     "name": "Brittleshin Pass",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Brittleshin Pass by its door 821c0:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeWarlockLair",
     "points": [
      [
       -22967.7,
       -35516.3,
       -4089.5
      ],
      [
       -23207.7,
       -35377.7,
       -4089.5
      ],
      [
       -23207.7,
       -35654.9,
       -4089.5
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "cragwallow-slope",
     "name": "Cragwallow Slope",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Cragwallow Slope by its door 15d8b:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeWarlockLair",
     "points": [
      [
       156256.0,
       -2204.8,
       -6579.2
      ],
      [
       156016.0,
       -2066.2,
       -6579.2
      ],
      [
       156016.0,
       -2343.4,
       -6579.2
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "dimhollow-crypt",
     "name": "Dimhollow Crypt",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Dimhollow Crypt by its door 2f6e:Dawnguard.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDraugrCrypt",
     "points": [
      [
       5730.5,
       64870.3,
       -4903.9
      ],
      [
       5490.5,
       65008.9,
       -4903.9
      ],
      [
       5490.5,
       64731.7,
       -4903.9
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "redwater-den",
     "name": "Redwater Den",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Redwater Den by its door 5eb4:Dawnguard.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeVampireLair",
     "points": [
      [
       135621.5,
       -75689.1,
       11376.3
      ],
      [
       135381.5,
       -75550.5,
       11376.3
      ],
      [
       135381.5,
       -75827.7,
       11376.3
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "ruunvald",
     "name": "Ruunvald",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Ruunvald by its door 13821:Dawnguard.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeWarlockLair",
     "points": [
      [
       179798.9,
       -51567.7,
       4150.4
      ],
      [
       179558.9,
       -51429.1,
       4150.4
      ],
      [
       179558.9,
       -51706.3,
       4150.4
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "darklight-tower",
     "name": "Darklight Tower",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Darklight Tower by its door 15d91:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeWarlockLair",
     "points": [
      [
       148898.8,
       -116505.0,
       12825.1
      ],
      [
       148658.8,
       -116366.4,
       12825.1
      ],
      [
       148658.8,
       -116643.6,
       12825.1
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "fellglow-keep",
     "name": "Fellglow Keep",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Fellglow Keep by its door 71aa3:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeWarlockLair",
     "points": [
      [
       62536.8,
       8782.8,
       -1238.4
      ],
      [
       62296.8,
       8921.4,
       -1238.4
      ],
      [
       62296.8,
       8644.2,
       -1238.4
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "forelhost",
     "name": "Forelhost",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Forelhost by its door 15dcb:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDragonPriestLair",
     "points": [
      [
       183131.2,
       -113764.4,
       17910.3
      ],
      [
       182891.2,
       -113625.8,
       17910.3
      ],
      [
       182891.2,
       -113903.0,
       17910.3
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "forsaken-cave",
     "name": "Forsaken Cave",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Forsaken Cave by its door 15dcd:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDraugrCrypt",
     "points": [
      [
       87638.7,
       50781.9,
       -6327.7
      ],
      [
       87398.7,
       50920.5,
       -6327.7
      ],
      [
       87398.7,
       50643.3,
       -6327.7
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "geirmunds-hall",
     "name": "Geirmund's Hall",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Geirmund's Hall by its door 15de7:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDraugrCrypt",
     "points": [
      [
       89738.8,
       -64509.1,
       11049.3
      ],
      [
       89498.8,
       -64370.5,
       11049.3
      ],
      [
       89498.8,
       -64647.7,
       11049.3
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "haemars-shame",
     "name": "Haemar's Shame",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Haemar's Shame by its door 52537:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeVampireLair",
     "points": [
      [
       55173.9,
       -81474.9,
       15433.7
      ],
      [
       54933.9,
       -81336.3,
       15433.7
      ],
      [
       54933.9,
       -81613.5,
       15433.7
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "harmugstahl",
     "name": "Harmugstahl",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Harmugstahl by its door 15e01:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeWarlockLair",
     "points": [
      [
       -137063.3,
       55399.5,
       -7894.3
      ],
      [
       -137303.3,
       55538.1,
       -7894.3
      ],
      [
       -137303.3,
       55260.9,
       -7894.3
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "high-gate-ruins",
     "name": "High Gate Ruins",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving High Gate Ruins by its door 15e03:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDragonPriestLair",
     "points": [
      [
       -18677.9,
       105907.4,
       -12683.0
      ],
      [
       -18917.9,
       106046.0,
       -12683.0
      ],
      [
       -18917.9,
       105768.8,
       -12683.0
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "hillgrunds-tomb",
     "name": "Hillgrund's Tomb",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Hillgrund's Tomb by its door 15ece:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDraugrCrypt",
     "points": [
      [
       80567.6,
       -17761.1,
       -6782.8
      ],
      [
       80327.6,
       -17622.5,
       -6782.8
      ],
      [
       80327.6,
       -17899.7,
       -6782.8
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "kilkreath-ruins",
     "name": "Kilkreath Ruins",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Kilkreath Ruins by its door 26cfa:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDragonPriestLair",
     "points": [
      [
       -89963.7,
       99799.8,
       -7978.3
      ],
      [
       -90203.7,
       99938.4,
       -7978.3
      ],
      [
       -90203.7,
       99661.2,
       -7978.3
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "korvanjund",
     "name": "Korvanjund",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Korvanjund by its door 15d85:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDraugrCrypt",
     "points": [
      [
       55855.6,
       31732.9,
       -8539.6
      ],
      [
       55615.6,
       31871.5,
       -8539.6
      ],
      [
       55615.6,
       31594.3,
       -8539.6
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "maras-eye-pond",
     "name": "Mara's Eye Pond",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Mara's Eye Pond by its door dbf4d:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeVampireLair",
     "points": [
      [
       109118.9,
       9583.1,
       -9470.7
      ],
      [
       108878.9,
       9721.7,
       -9470.7
      ],
      [
       108878.9,
       9444.5,
       -9470.7
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "morvunskar",
     "name": "Morvunskar",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Morvunskar by its door 15e4b:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeWarlockLair",
     "points": [
      [
       119151.7,
       19795.6,
       -10205.2
      ],
      [
       118911.7,
       19934.2,
       -10205.2
      ],
      [
       118911.7,
       19657.0,
       -10205.2
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "nightcaller-temple",
     "name": "Nightcaller Temple",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Nightcaller Temple by its door 17081:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeWarlockLair",
     "points": [
      [
       40685.8,
       100425.2,
       -7147.3
      ],
      [
       40445.8,
       100563.8,
       -7147.3
      ],
      [
       40445.8,
       100286.6,
       -7147.3
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "northwatch-keep",
     "name": "Northwatch Keep",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Northwatch Keep by its door 15e5b:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeWarlockLair",
     "points": [
      [
       -145103.9,
       116978.5,
       -13634.9
      ],
      [
       -145343.9,
       117117.1,
       -13634.9
      ],
      [
       -145343.9,
       116839.9,
       -13634.9
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "pinemoon-cave",
     "name": "Pinemoon Cave",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Pinemoon Cave by its door 15e61:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeVampireLair",
     "points": [
      [
       -116184.5,
       92840.2,
       -7123.5
      ],
      [
       -116424.5,
       92978.8,
       -7123.5
      ],
      [
       -116424.5,
       92701.6,
       -7123.5
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "potemas-catacombs",
     "name": "Potema's Catacombs",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Potema's Catacombs by its door 988dd:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeVampireLair",
     "points": [
      [
       -60354.3,
       120777.3,
       -9164.0
      ],
      [
       -60594.3,
       120915.9,
       -9164.0
      ],
      [
       -60594.3,
       120638.7,
       -9164.0
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "ragnvald",
     "name": "Ragnvald",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Ragnvald by its door 15e6f:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDragonPriestLair",
     "points": [
      [
       -176228.8,
       27740.8,
       476.5
      ],
      [
       -176468.8,
       27879.4,
       476.5
      ],
      [
       -176468.8,
       27602.2,
       476.5
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "reachcliff-cave",
     "name": "Reachcliff Cave",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Reachcliff Cave by its door 15ee0:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDraugrCrypt",
     "points": [
      [
       -134200.8,
       -11681.4,
       -5229.5
      ],
      [
       -134440.8,
       -11542.8,
       -5229.5
      ],
      [
       -134440.8,
       -11820.0,
       -5229.5
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "reachwater-rock",
     "name": "Reachwater Rock",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Reachwater Rock by its door 15e75:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDraugrCrypt",
     "points": [
      [
       -140776.0,
       -3536.0,
       -7211.0
      ],
      [
       -141016.0,
       -3397.4,
       -7211.0
      ],
      [
       -141016.0,
       -3674.6,
       -7211.0
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "shroud-hearth-barrow",
     "name": "Shroud Hearth Barrow",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Shroud Hearth Barrow by its door 6ccbc:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDraugrCrypt",
     "points": [
      [
       79984.0,
       -62032.0,
       11232.0
      ],
      [
       79744.0,
       -61893.4,
       11232.0
      ],
      [
       79744.0,
       -62170.6,
       11232.0
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "snow-veil-sanctum",
     "name": "Snow Veil Sanctum",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Snow Veil Sanctum by its door 20a87:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDraugrCrypt",
     "points": [
      [
       137500.0,
       76615.2,
       -11009.0
      ],
      [
       137260.0,
       76753.8,
       -11009.0
      ],
      [
       137260.0,
       76476.6,
       -11009.0
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "soljunds-sinkhole",
     "name": "Soljund's Sinkhole",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Soljund's Sinkhole by its door 15eae:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDraugrCrypt",
     "points": [
      [
       -117645.5,
       6016.7,
       -5493.3
      ],
      [
       -117885.5,
       6155.3,
       -5493.3
      ],
      [
       -117885.5,
       5878.1,
       -5493.3
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "sunderstone-gorge",
     "name": "Sunderstone Gorge",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Sunderstone Gorge by its door f5ea7:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeWarlockLair",
     "points": [
      [
       -60238.1,
       -38308.1,
       -679.6
      ],
      [
       -60478.1,
       -38169.5,
       -679.6
      ],
      [
       -60478.1,
       -38446.7,
       -679.6
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "valthume",
     "name": "Valthume",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Valthume by its door 8d5ca:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDragonPriestLair",
     "points": [
      [
       -115055.4,
       -32866.0,
       489.1
      ],
      [
       -115295.4,
       -32727.4,
       489.1
      ],
      [
       -115295.4,
       -33004.6,
       489.1
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "volskygge",
     "name": "Volskygge",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Volskygge by its door 15ecc:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDragonPriestLair",
     "points": [
      [
       -132370.6,
       91964.0,
       -6941.9
      ],
      [
       -132610.6,
       92102.6,
       -6941.9
      ],
      [
       -132610.6,
       91825.4,
       -6941.9
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "volunruud",
     "name": "Volunruud",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Volunruud by its door 15e05:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDraugrCrypt",
     "points": [
      [
       10017.6,
       31705.3,
       -1530.2
      ],
      [
       9777.6,
       31843.9,
       -1530.2
      ],
      [
       9777.6,
       31566.7,
       -1530.2
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "wolfskull-cave",
     "name": "Wolfskull Cave",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Wolfskull Cave by its door 15ed8:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeWarlockLair",
     "points": [
      [
       -96656.0,
       107384.7,
       -6074.5
      ],
      [
       -96896.0,
       107523.3,
       -6074.5
      ],
      [
       -96896.0,
       107246.1,
       -6074.5
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "yngol-barrow",
     "name": "Yngol Barrow",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Yngol Barrow by its door 15e1d:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDraugrCrypt",
     "points": [
      [
       158609.7,
       47160.3,
       -13554.7
      ],
      [
       158369.7,
       47298.9,
       -13554.7
      ],
      [
       158369.7,
       47021.7,
       -13554.7
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "ysgramors-tomb",
     "name": "Ysgramor's Tomb",
     "world": "3c:Skyrim.esm",
     "from": "three points round where the game puts anybody leaving Ysgramor's Tomb by its door 197f0:Skyrim.esm (the XTEL of its inside door), 160 units out and 48 up; Skyrim marks it LocTypeDraugrCrypt",
     "points": [
      [
       94989.5,
       120776.2,
       -13471.4
      ],
      [
       94749.5,
       120914.8,
       -13471.4
      ],
      [
       94749.5,
       120637.6,
       -13471.4
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    }
   ],
   "locks": {
    "buildings": [],
    "holds": []
   }
  },
  {
   "id": "undead-roads",
   "name": "The undead on the roads",
   "about": "Small groups of the dead wander the roads and hillsides, five in each hold, where Skyrim's own wandering creatures would be. A killed one is gone for the run.",
   "leash": 1024,
   "tier": 2,
   "bodyMinutes": 5,
   "groups": [
    {
     "id": "roads-eastmarch-1",
     "name": "On the roads of Eastmarch, 1",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       133928.3,
       -19179.6,
       -10470.2
      ],
      [
       133703.3,
       -19049.7,
       -10470.2
      ],
      [
       133703.3,
       -19309.5,
       -10470.2
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-eastmarch-2",
     "name": "On the roads of Eastmarch, 2",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       170947.9,
       48935.7,
       -13438.2
      ],
      [
       170722.9,
       49065.6,
       -13438.2
      ],
      [
       170722.9,
       48805.8,
       -13438.2
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-eastmarch-3",
     "name": "On the roads of Eastmarch, 3",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       193147.7,
       -35578.2,
       12286.6
      ],
      [
       192922.7,
       -35448.3,
       12286.6
      ],
      [
       192922.7,
       -35708.1,
       12286.6
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "roads-eastmarch-4",
     "name": "On the roads of Eastmarch, 4",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       98857.7,
       19281.9,
       -6482.7
      ],
      [
       98632.7,
       19411.8,
       -6482.7
      ],
      [
       98632.7,
       19152.0,
       -6482.7
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-eastmarch-5",
     "name": "On the roads of Eastmarch, 5",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       92546.1,
       -33496.4,
       -2860.9
      ],
      [
       92321.1,
       -33366.5,
       -2860.9
      ],
      [
       92321.1,
       -33626.3,
       -2860.9
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-falkreath-1",
     "name": "On the roads of Falkreath hold, 1",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -31938.7,
       -44928.0,
       911.4
      ],
      [
       -32163.7,
       -44798.1,
       911.4
      ],
      [
       -32163.7,
       -45057.9,
       911.4
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "roads-falkreath-2",
     "name": "On the roads of Falkreath hold, 2",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       58335.3,
       -76198.0,
       12916.1
      ],
      [
       58110.3,
       -76068.1,
       12916.1
      ],
      [
       58110.3,
       -76327.9,
       12916.1
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-falkreath-3",
     "name": "On the roads of Falkreath hold, 3",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       2594.3,
       -114392.8,
       14964.0
      ],
      [
       2369.3,
       -114262.9,
       14964.0
      ],
      [
       2369.3,
       -114522.7,
       14964.0
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-falkreath-4",
     "name": "On the roads of Falkreath hold, 4",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -46376.4,
       -95516.8,
       633.2
      ],
      [
       -46601.4,
       -95386.9,
       633.2
      ],
      [
       -46601.4,
       -95646.7,
       633.2
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "roads-falkreath-5",
     "name": "On the roads of Falkreath hold, 5",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       16702.2,
       -59527.6,
       4744.5
      ],
      [
       16477.2,
       -59397.7,
       4744.5
      ],
      [
       16477.2,
       -59657.5,
       4744.5
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-haafingar-1",
     "name": "On the roads of Haafingar, 1",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -88739.9,
       115583.7,
       -4489.5
      ],
      [
       -88964.9,
       115713.6,
       -4489.5
      ],
      [
       -88964.9,
       115453.8,
       -4489.5
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-haafingar-2",
     "name": "On the roads of Haafingar, 2",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -145941.0,
       121020.6,
       -13675.2
      ],
      [
       -146166.0,
       121150.5,
       -13675.2
      ],
      [
       -146166.0,
       120890.7,
       -13675.2
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "roads-haafingar-3",
     "name": "On the roads of Haafingar, 3",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -85519.2,
       59806.2,
       -11375.6
      ],
      [
       -85744.2,
       59936.1,
       -11375.6
      ],
      [
       -85744.2,
       59676.3,
       -11375.6
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-haafingar-4",
     "name": "On the roads of Haafingar, 4",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -42064.5,
       119541.9,
       -13895.7
      ],
      [
       -42289.5,
       119671.8,
       -13895.7
      ],
      [
       -42289.5,
       119412.0,
       -13895.7
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-haafingar-5",
     "name": "On the roads of Haafingar, 5",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -68001.2,
       149155.8,
       -13874.2
      ],
      [
       -68226.2,
       149285.7,
       -13874.2
      ],
      [
       -68226.2,
       149025.9,
       -13874.2
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "roads-hjaalmarch-1",
     "name": "On the roads of Hjaalmarch, 1",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -61800.9,
       26492.5,
       -6640.7
      ],
      [
       -62025.9,
       26622.4,
       -6640.7
      ],
      [
       -62025.9,
       26362.6,
       -6640.7
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-hjaalmarch-2",
     "name": "On the roads of Hjaalmarch, 2",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -27458.8,
       100176.0,
       -13746.1
      ],
      [
       -27683.8,
       100305.9,
       -13746.1
      ],
      [
       -27683.8,
       100046.1,
       -13746.1
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-hjaalmarch-3",
     "name": "On the roads of Hjaalmarch, 3",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -88979.2,
       80906.4,
       -12793.8
      ],
      [
       -89204.2,
       81036.3,
       -12793.8
      ],
      [
       -89204.2,
       80776.5,
       -12793.8
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "roads-hjaalmarch-4",
     "name": "On the roads of Hjaalmarch, 4",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -9326.1,
       40482.7,
       -2672.3
      ],
      [
       -9551.1,
       40612.6,
       -2672.3
      ],
      [
       -9551.1,
       40352.8,
       -2672.3
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-hjaalmarch-5",
     "name": "On the roads of Hjaalmarch, 5",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -46478.3,
       59793.0,
       -11874.9
      ],
      [
       -46703.3,
       59922.9,
       -11874.9
      ],
      [
       -46703.3,
       59663.1,
       -11874.9
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-pale-1",
     "name": "On the roads of the Pale, 1",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       43517.3,
       54332.6,
       -9278.6
      ],
      [
       43292.3,
       54462.5,
       -9278.6
      ],
      [
       43292.3,
       54202.7,
       -9278.6
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "roads-pale-2",
     "name": "On the roads of the Pale, 2",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       112434.9,
       36036.0,
       -11170.9
      ],
      [
       112209.9,
       36165.9,
       -11170.9
      ],
      [
       112209.9,
       35906.1,
       -11170.9
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-pale-3",
     "name": "On the roads of the Pale, 3",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -4153.8,
       103865.4,
       -11319.8
      ],
      [
       -4378.8,
       103995.3,
       -11319.8
      ],
      [
       -4378.8,
       103735.5,
       -11319.8
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-pale-4",
     "name": "On the roads of the Pale, 4",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       42249.9,
       110082.2,
       -12070.6
      ],
      [
       42024.9,
       110212.1,
       -12070.6
      ],
      [
       42024.9,
       109952.3,
       -12070.6
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "roads-pale-5",
     "name": "On the roads of the Pale, 5",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       76099.8,
       18374.1,
       1412.5
      ],
      [
       75874.8,
       18504.0,
       1412.5
      ],
      [
       75874.8,
       18244.2,
       1412.5
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-reach-1",
     "name": "On the roads of the Reach, 1",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -131834.6,
       -19888.5,
       1516.0
      ],
      [
       -132059.6,
       -19758.6,
       1516.0
      ],
      [
       -132059.6,
       -20018.4,
       1516.0
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-reach-2",
     "name": "On the roads of the Reach, 2",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -8549.6,
       17899.0,
       -6655.3
      ],
      [
       -8774.6,
       18028.9,
       -6655.3
      ],
      [
       -8774.6,
       17769.1,
       -6655.3
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "roads-reach-3",
     "name": "On the roads of the Reach, 3",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -154007.2,
       74088.1,
       -4910.6
      ],
      [
       -154232.2,
       74218.0,
       -4910.6
      ],
      [
       -154232.2,
       73958.2,
       -4910.6
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-reach-4",
     "name": "On the roads of the Reach, 4",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -98965.0,
       27114.6,
       -2839.9
      ],
      [
       -99190.0,
       27244.5,
       -2839.9
      ],
      [
       -99190.0,
       26984.7,
       -2839.9
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-reach-5",
     "name": "On the roads of the Reach, 5",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -111131.5,
       70130.8,
       -10851.1
      ],
      [
       -111356.5,
       70260.7,
       -10851.1
      ],
      [
       -111356.5,
       70000.9,
       -10851.1
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "roads-rift-1",
     "name": "On the roads of the Rift, 1",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       140965.7,
       -76774.5,
       11070.0
      ],
      [
       140740.7,
       -76644.6,
       11070.0
      ],
      [
       140740.7,
       -76904.4,
       11070.0
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-rift-2",
     "name": "On the roads of the Rift, 2",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       207917.7,
       -118041.0,
       12242.8
      ],
      [
       207692.7,
       -117911.1,
       12242.8
      ],
      [
       207692.7,
       -118170.9,
       12242.8
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-rift-3",
     "name": "On the roads of the Rift, 3",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       79751.9,
       -93953.8,
       16288.3
      ],
      [
       79526.9,
       -93823.9,
       16288.3
      ],
      [
       79526.9,
       -94083.7,
       16288.3
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "roads-rift-4",
     "name": "On the roads of the Rift, 4",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       103419.3,
       -34553.3,
       -5653.9
      ],
      [
       103194.3,
       -34423.4,
       -5653.9
      ],
      [
       103194.3,
       -34683.2,
       -5653.9
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-rift-5",
     "name": "On the roads of the Rift, 5",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       183164.5,
       -52479.9,
       7300.8
      ],
      [
       182939.5,
       -52350.0,
       7300.8
      ],
      [
       182939.5,
       -52609.8,
       7300.8
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-whiterun-1",
     "name": "On the roads of Whiterun hold, 1",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -14417.0,
       3801.4,
       -6884.7
      ],
      [
       -14642.0,
       3931.3,
       -6884.7
      ],
      [
       -14642.0,
       3671.5,
       -6884.7
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "roads-whiterun-2",
     "name": "On the roads of Whiterun hold, 2",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       65308.7,
       4504.4,
       -938.9
      ],
      [
       65083.7,
       4634.3,
       -938.9
      ],
      [
       65083.7,
       4374.5,
       -938.9
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-whiterun-3",
     "name": "On the roads of Whiterun hold, 3",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       -93233.5,
       13394.3,
       -1506.0
      ],
      [
       -93458.5,
       13524.2,
       -1506.0
      ],
      [
       -93458.5,
       13264.4,
       -1506.0
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-whiterun-4",
     "name": "On the roads of Whiterun hold, 4",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       33693.7,
       -27065.9,
       -1234.6
      ],
      [
       33468.7,
       -26936.0,
       -1234.6
      ],
      [
       33468.7,
       -27195.8,
       -1234.6
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "roads-whiterun-5",
     "name": "On the roads of Whiterun hold, 5",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       22992.3,
       20632.7,
       -3899.4
      ],
      [
       22767.3,
       20762.6,
       -3899.4
      ],
      [
       22767.3,
       20502.8,
       -3899.4
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-winterhold-1",
     "name": "On the roads of Winterhold hold, 1",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       124287.2,
       60363.5,
       -3332.8
      ],
      [
       124062.2,
       60493.4,
       -3332.8
      ],
      [
       124062.2,
       60233.6,
       -3332.8
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-winterhold-2",
     "name": "On the roads of Winterhold hold, 2",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       119748.9,
       131198.9,
       -13843.6
      ],
      [
       119523.9,
       131328.8,
       -13843.6
      ],
      [
       119523.9,
       131069.0,
       -13843.6
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "roads-winterhold-3",
     "name": "On the roads of Winterhold hold, 3",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       70470.2,
       71128.1,
       -2586.2
      ],
      [
       70245.2,
       71258.0,
       -2586.2
      ],
      [
       70245.2,
       70998.2,
       -2586.2
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-winterhold-4",
     "name": "On the roads of Winterhold hold, 4",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       177469.1,
       66117.6,
       -13853.6
      ],
      [
       177244.1,
       66247.5,
       -13853.6
      ],
      [
       177244.1,
       65987.7,
       -13853.6
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    },
    {
     "id": "roads-winterhold-5",
     "name": "On the roads of Winterhold hold, 5",
     "world": "3c:Skyrim.esm",
     "from": "three points round a spot where Skyrim stands its wandering creatures (LvlAmbientCreatures), picked five a hold as far apart as they go, 150 units out and 48 up",
     "points": [
      [
       150314.5,
       93611.1,
       -13896.0
      ],
      [
       150089.5,
       93741.0,
       -13896.0
      ],
      [
       150089.5,
       93481.2,
       -13896.0
      ]
     ],
     "bases": [
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    }
   ],
   "locks": {
    "buildings": [],
    "holds": []
   }
  },
  {
   "id": "held-markarth",
   "name": "Markarth held by the Forsworn",
   "about": "The Forsworn took Markarth after the uprising and hold its streets and Understone Keep. Its own people are dead.",
   "leash": 768,
   "tier": 2,
   "takes": true,
   "bodyMinutes": 5,
   "town": {
    "worlds": [
     "16d71:Skyrim.esm"
    ],
    "squares": {
     "3c:Skyrim.esm": [
      "-39,0",
      "-39,2",
      "-40,0",
      "-41,1",
      "-42,0",
      "-42,1",
      "-43,0",
      "-43,1"
     ]
    }
   },
   "groups": [
    {
     "id": "streets-1",
     "name": "The streets, 1",
     "world": "16d71:Skyrim.esm",
     "from": "where the city guards of the game stood (their placed actors, cut by the catalogue)",
     "points": [
      [
       -178116.1,
       3680.6,
       -2234.9
      ],
      [
       -177944.5,
       3851.7,
       -2398.9
      ],
      [
       -177874.5,
       3652.7,
       -2398.9
      ],
      [
       -177830.9,
       3367.9,
       -2393.1
      ]
     ],
     "bases": [
      "ad7b4:Skyrim.esm",
      "43bde:Skyrim.esm",
      "ad7b5:Skyrim.esm",
      "43be4:Skyrim.esm"
     ]
    },
    {
     "id": "streets-2",
     "name": "The streets, 2",
     "world": "16d71:Skyrim.esm",
     "from": "where the city guards of the game stood (their placed actors, cut by the catalogue)",
     "points": [
      [
       -178583.5,
       5298.9,
       -2169.6
      ],
      [
       -178751.5,
       5128.3,
       -2168.3
      ],
      [
       -178521.3,
       5049.9,
       -2176.8
      ],
      [
       -178267.4,
       5107.8,
       -2158.3
      ]
     ],
     "bases": [
      "43bde:Skyrim.esm",
      "ad7b5:Skyrim.esm",
      "43be4:Skyrim.esm",
      "43bdd:Skyrim.esm"
     ]
    },
    {
     "id": "streets-3",
     "name": "The streets, 3",
     "world": "16d71:Skyrim.esm",
     "from": "where the city guards of the game stood (their placed actors, cut by the catalogue)",
     "points": [
      [
       -177671.4,
       4779.0,
       -2706.4
      ],
      [
       -177744.8,
       4647.9,
       -2640.5
      ],
      [
       -177968.8,
       4588.4,
       -2492.0
      ],
      [
       -177567.8,
       4046.6,
       -2635.2
      ]
     ],
     "bases": [
      "ad7b5:Skyrim.esm",
      "43be4:Skyrim.esm",
      "43bdd:Skyrim.esm",
      "f9616:Skyrim.esm"
     ]
    },
    {
     "id": "markarthunderstonekeep",
     "name": "Understone Keep",
     "world": "16df2:Skyrim.esm",
     "from": "where the game's own people of Understone Keep stood",
     "points": [
      [
       -4416.0,
       1952.0,
       6896.0
      ],
      [
       270.3,
       2007.4,
       6898.6
      ],
      [
       -3434.5,
       2669.8,
       6883.2
      ],
      [
       -3037.0,
       2662.7,
       6882.3
      ]
     ],
     "bases": [
      "43bde:Skyrim.esm",
      "ad7b5:Skyrim.esm",
      "43be4:Skyrim.esm",
      "43bdd:Skyrim.esm"
     ]
    },
    {
     "id": "markarthsilverbloodinn",
     "name": "The Silver-Blood Inn",
     "world": "16dfe:Skyrim.esm",
     "from": "where the game's own people of the Silver-Blood Inn stood",
     "points": [
      [
       -4383.1,
       -985.4,
       144.0
      ],
      [
       -5614.0,
       -1259.8,
       -8.0
      ],
      [
       -4019.7,
       -1594.5,
       178.4
      ],
      [
       -6858.6,
       -1032.6,
       144.0
      ]
     ],
     "bases": [
      "43bde:Skyrim.esm",
      "ad7b5:Skyrim.esm",
      "43be4:Skyrim.esm",
      "43bdd:Skyrim.esm"
     ]
    },
    {
     "id": "markarthtempleofdibella",
     "name": "The Temple of Dibella",
     "world": "16df3:Skyrim.esm",
     "from": "where the game's own people of the Temple of Dibella stood",
     "points": [
      [
       -1833.8,
       -59.6,
       77.2
      ],
      [
       -1756.4,
       70.3,
       76.0
      ],
      [
       -1989.3,
       -6.5,
       72.3
      ]
     ],
     "bases": [
      "43bde:Skyrim.esm",
      "ad7b5:Skyrim.esm",
      "43be4:Skyrim.esm"
     ]
    }
   ],
   "locks": {
    "buildings": [
     "15237:Skyrim.esm",
     "161ed:Skyrim.esm",
     "16203:Skyrim.esm",
     "16d72:Skyrim.esm",
     "16df2:Skyrim.esm",
     "16df3:Skyrim.esm",
     "16df4:Skyrim.esm",
     "16df5:Skyrim.esm",
     "16df6:Skyrim.esm",
     "16df7:Skyrim.esm",
     "16dfa:Skyrim.esm",
     "16dfb:Skyrim.esm",
     "16dfc:Skyrim.esm",
     "16dfd:Skyrim.esm",
     "16dfe:Skyrim.esm",
     "16dff:Skyrim.esm",
     "16e00:Skyrim.esm",
     "18be9:Skyrim.esm",
     "1c389:Skyrim.esm",
     "23fd4:Skyrim.esm",
     "30313:Skyrim.esm",
     "36a72:Skyrim.esm",
     "3ea9d:Skyrim.esm",
     "46ff9:Skyrim.esm",
     "473ca:Skyrim.esm",
     "4740e:Skyrim.esm",
     "547f0:Skyrim.esm",
     "597d4:Skyrim.esm",
     "8e906:Skyrim.esm"
    ],
    "holds": [
     "markarth"
    ]
   }
  },
  {
   "id": "markarth-siege",
   "name": "The Siege of Markarth",
   "about": "The Storyteller's Legend: the Forsworn have held Markarth for two and a half years. Told once, so it only goes on by its own switch, and it ends when its story does. Whoever dies in the city is gone for good, by the yes they gave at its gate. Its own people are dead, hidden or prisoners.",
   "leash": 768,
   "tier": 5,
   "takes": true,
   "apart": true,
   "gold": [
    1,
    30
   ],
   "bodyMinutes": 5,
   "town": {
    "worlds": [
     "16d71:Skyrim.esm",
     "55215:Skyrim.esm",
     "571b4:Skyrim.esm",
     "58b4d:Skyrim.esm",
     "58b4c:Skyrim.esm"
    ],
    "squares": {
     "3c:Skyrim.esm": [
      "-39,0",
      "-39,2",
      "-40,0",
      "-41,1",
      "-42,0",
      "-42,1",
      "-43,0",
      "-43,1"
     ]
    }
   },
   "locks": {
    "buildings": [
     "15237:Skyrim.esm",
     "161ed:Skyrim.esm",
     "16203:Skyrim.esm",
     "16d72:Skyrim.esm",
     "16df2:Skyrim.esm",
     "16df3:Skyrim.esm",
     "16df4:Skyrim.esm",
     "16df5:Skyrim.esm",
     "16df6:Skyrim.esm",
     "16df7:Skyrim.esm",
     "16dfa:Skyrim.esm",
     "16dfb:Skyrim.esm",
     "16dfc:Skyrim.esm",
     "16dfd:Skyrim.esm",
     "16dfe:Skyrim.esm",
     "16dff:Skyrim.esm",
     "16e00:Skyrim.esm",
     "18be9:Skyrim.esm",
     "1c389:Skyrim.esm",
     "23fd4:Skyrim.esm",
     "30313:Skyrim.esm",
     "36a72:Skyrim.esm",
     "3ea9d:Skyrim.esm",
     "46ff9:Skyrim.esm",
     "473ca:Skyrim.esm",
     "4740e:Skyrim.esm",
     "547f0:Skyrim.esm",
     "597d4:Skyrim.esm",
     "8e906:Skyrim.esm"
    ],
    "holds": [
     "markarth"
    ]
   },
   "forGood": {
    "ends": "death",
    "words": [
     "The Forsworn hold everything past these walls, and more than a hundred of them stand inside.",
     "If your character dies in Markarth while the siege is on, they are gone for good. Nobody wakes them at a temple, and they cannot be played in Skyrim again.",
     "Do not go in alone. The Army asks for five or more.",
     "Do you go in?"
    ],
    "cells": [
     "16d71:Skyrim.esm",
     "55215:Skyrim.esm",
     "571b4:Skyrim.esm",
     "58b4d:Skyrim.esm",
     "58b4c:Skyrim.esm",
     "15237:Skyrim.esm",
     "161ed:Skyrim.esm",
     "16203:Skyrim.esm",
     "16d72:Skyrim.esm",
     "16df2:Skyrim.esm",
     "16df3:Skyrim.esm",
     "16df4:Skyrim.esm",
     "16df5:Skyrim.esm",
     "16df6:Skyrim.esm",
     "16df7:Skyrim.esm",
     "16dfa:Skyrim.esm",
     "16dfb:Skyrim.esm",
     "16dfc:Skyrim.esm",
     "16dfd:Skyrim.esm",
     "16dfe:Skyrim.esm",
     "16dff:Skyrim.esm",
     "16e00:Skyrim.esm",
     "18be9:Skyrim.esm",
     "1c389:Skyrim.esm",
     "23fd4:Skyrim.esm",
     "30313:Skyrim.esm",
     "36a72:Skyrim.esm",
     "3ea9d:Skyrim.esm",
     "46ff9:Skyrim.esm",
     "473ca:Skyrim.esm",
     "4740e:Skyrim.esm",
     "547f0:Skyrim.esm",
     "597d4:Skyrim.esm",
     "8e906:Skyrim.esm"
    ],
    "doors": [
     "1c389:Skyrim.esm",
     "b0996a:Thornswood-Content.esp"
    ],
    "outside": {
     "world": "3c:Skyrim.esm",
     "pos": [
      -173158,
      5467.8,
      -3348.7
     ],
     "turn": 76
    }
   },
   "opens": [
    "dc537:Skyrim.esm",
    "bf4d4:Skyrim.esm",
    "c5a3b:Skyrim.esm",
    "e7e6e:Skyrim.esm",
    "505be:Skyrim.esm",
    "7be26:Skyrim.esm",
    "18bf9:Skyrim.esm",
    "1cdd2:Skyrim.esm",
    "5486b:Skyrim.esm",
    "10531b:Skyrim.esm",
    "88291:Skyrim.esm",
    "69e96:Skyrim.esm",
    "76c4a:Skyrim.esm",
    "77d5b:Skyrim.esm"
   ],
   "sums": [
    {
     "tell": "ballistas-out",
     "of": [
      "ballistas-turned",
      "cache-burned"
     ],
     "least": 1
    },
    {
     "tell": "they-leave",
     "of": [
      "surrender",
      "settlement"
     ],
     "least": 1
    },
    {
     "tell": "foragers-out",
     "of": [
      "foragers-gone",
      "they-leave"
     ],
     "least": 1
    },
    {
     "tell": "mercs-out",
     "of": [
      "mercs-gone",
      "they-leave"
     ],
     "least": 1
    },
    {
     "tell": "informed",
     "of": [
      "road-freed",
      "camp-freed",
      "stable-told"
     ],
     "least": 1
    },
    {
     "tell": "ballistas-quiet",
     "of": [
      "ballistas-off",
      "ballistas-out"
     ],
     "least": 1
    },
    {
     "tell": "clues",
     "of": [
      "clue-tavern",
      "clue-temple",
      "clue-house",
      "clue-mine",
      "clue-bank"
     ],
     "least": 2
    },
    {
     "tell": "maeric-answered",
     "of": [
      "maeric-fights",
      "surrender",
      "settlement"
     ],
     "least": 1
    },
    {
     "tell": "maeric-settled",
     "of": [
      "maeric-dead",
      "surrender",
      "settlement"
     ],
     "least": 1
    },
    {
     "tell": "leaders-broken",
     "of": [
      "claren-dead",
      "hroldis-dead",
      "valthume-dead",
      "rhorik-dead",
      "second-dead",
      "third-dead"
     ],
     "least": 4
    },
    {
     "tell": "ritual-stopped",
     "of": [
      "prisoners-freed",
      "third-dead",
      "shrine-broken"
     ],
     "least": 3
    },
    {
     "tell": "leaders-dead",
     "of": [
      "claren-dead",
      "hroldis-dead",
      "valthume-dead",
      "rhorik-dead",
      "second-dead",
      "third-dead"
     ],
     "least": 6
    },
    {
     "tell": "city-won",
     "of": [
      "leaders-dead",
      "maeric-settled"
     ],
     "least": 2
    }
   ],
   "loot": {
    "rooms": [
     "16df2:Skyrim.esm",
     "16df3:Skyrim.esm",
     "3ea9d:Skyrim.esm",
     "16dfe:Skyrim.esm",
     "16e00:Skyrim.esm",
     "18be9:Skyrim.esm",
     "16203:Skyrim.esm",
     "597d4:Skyrim.esm",
     "16d72:Skyrim.esm",
     "16df4:Skyrim.esm",
     "30313:Skyrim.esm",
     "23fd4:Skyrim.esm",
     "16df5:Skyrim.esm",
     "16dfa:Skyrim.esm",
     "16dfb:Skyrim.esm",
     "16dfc:Skyrim.esm",
     "16dfd:Skyrim.esm",
     "16dff:Skyrim.esm",
     "16df6:Skyrim.esm"
    ],
    "endChest": "c5f60:Skyrim.esm",
    "when": "city-won",
    "tells": "won",
    "shut": "The treasury's safe will not give while the leaders of the occupation stand.",
    "chests": {
     "c5f60:Skyrim.esm": {
      "theme": "forsworn",
      "end": [
       500,
       1000
      ],
      "gear": [
       [
        "glass armor"
       ],
       [
        "ebony armor"
       ],
       [
        "Forsworn bow",
        "Forsworn staff"
       ],
       [
        "forsworn sword",
        "forsworn axe"
       ],
       [
        "Spell Tome: Fireball",
        "Spell Tome: Ice Storm",
        "Spell Tome: Chain Lightning"
       ],
       [
        "Bloodthorn"
       ],
       [
        "Eye of Melka"
       ],
       [
        "armor of the Old Gods"
       ],
       [
        "helmet of the Old Gods"
       ],
       [
        "gauntlets of the Old Gods"
       ],
       [
        "boots of the Old Gods"
       ],
       [
        "Briarheart Geis"
       ]
      ]
     }
    },
    "piles": {
     "theme": "forsworn",
     "urn": [
      10,
      30
     ],
     "chest": [
      50,
      100
     ],
     "things": {
      "chest": [
       5,
       7
      ]
     }
    }
   },
   "groups": [
    {
     "id": "army-whiterun",
     "name": "The Army, its commander in Whiterun",
     "world": "1a26f:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       20433,
       -7561,
       -3644
      ],
      "reach": 200,
      "apart": 130,
      "outside": true,
      "first": true
     },
     "points": [
      [
       20433,
       -7561,
       -3644.5
      ]
     ],
     "bases": [
      "ace4a6:Thornswood-Content.esp"
     ],
     "people": true,
     "names": [
      "Army Commander"
     ],
     "turns": [
      278
     ]
    },
    {
     "id": "soldiers-whiterun",
     "name": "The Army, two soldiers in Whiterun",
     "world": "1a26f:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       20433,
       -7561,
       -3644
      ],
      "reach": 320,
      "apart": 130,
      "outside": true,
      "first": true
     },
     "points": [
      [
       20305,
       -7497,
       -3644.2
      ],
      [
       20433,
       -7369,
       -3641.4
      ]
     ],
     "bases": [
      "85faa8:Thornswood-Content.esp",
      "85faa8:Thornswood-Content.esp"
     ],
     "people": true,
     "names": [
      "Army Soldier",
      "Army Soldier"
     ],
     "turns": [
      275,
      266
     ]
    },
    {
     "id": "army-solitude",
     "name": "The Army, its commander in Solitude",
     "world": "37edf:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -64400,
       104227,
       -8392
      ],
      "reach": 200,
      "apart": 130,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -64400,
       104227,
       -8392.8
      ]
     ],
     "bases": [
      "ace4a6:Thornswood-Content.esp"
     ],
     "people": true,
     "names": [
      "Army Commander"
     ],
     "turns": [
      290
     ]
    },
    {
     "id": "soldiers-solitude",
     "name": "The Army, two soldiers in Solitude",
     "world": "37edf:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -64400,
       104227,
       -8392
      ],
      "reach": 320,
      "apart": 130,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -64528,
       104163,
       -8397.1
      ],
      [
       -64272,
       104163,
       -8393.6
      ]
     ],
     "bases": [
      "85faa8:Thornswood-Content.esp",
      "85faa8:Thornswood-Content.esp"
     ],
     "people": true,
     "names": [
      "Army Soldier",
      "Army Soldier"
     ],
     "turns": [
      297,
      291
     ]
    },
    {
     "id": "army-windhelm",
     "name": "The Army, its commander in Windhelm",
     "world": "1691d:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       134845,
       35452,
       -12455
      ],
      "reach": 200,
      "apart": 130,
      "outside": true,
      "first": true
     },
     "points": [
      [
       134845,
       35452,
       -12455.3
      ]
     ],
     "bases": [
      "ace4a6:Thornswood-Content.esp"
     ],
     "people": true,
     "names": [
      "Army Commander"
     ],
     "turns": [
      159
     ]
    },
    {
     "id": "soldiers-windhelm",
     "name": "The Army, two soldiers in Windhelm",
     "world": "1691d:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       134845,
       35452,
       -12455
      ],
      "reach": 320,
      "apart": 130,
      "outside": true,
      "first": true
     },
     "points": [
      [
       134845,
       35580,
       -12430.5
      ],
      [
       134653,
       35580,
       -12447.1
      ]
     ],
     "bases": [
      "85faa8:Thornswood-Content.esp",
      "85faa8:Thornswood-Content.esp"
     ],
     "people": true,
     "names": [
      "Army Soldier",
      "Army Soldier"
     ],
     "turns": [
      164,
      148
     ]
    },
    {
     "id": "suartez",
     "name": "Karthwasten: the mine boss",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -132350,
       37900,
       -6080
      ],
      "reach": 450,
      "apart": 130,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -132414,
       37900,
       -6077.6
      ]
     ],
     "bases": [
      "95ec44:Thornswood-Content.esp"
     ],
     "people": true,
     "turns": [
      295
     ]
    },
    {
     "id": "karth-resident",
     "name": "Karthwasten: a resident",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -133205,
       39422,
       -5961
      ],
      "reach": 200,
      "apart": 130,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -133205,
       39422,
       -5961.9
      ]
     ],
     "bases": [
      "b997a6:Thornswood-Content.esp"
     ],
     "people": true,
     "turns": [
      214
     ]
    },
    {
     "id": "karth-hands",
     "name": "Karthwasten: a miner and a mercenary",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -133700,
       38064,
       -6090
      ],
      "reach": 300,
      "apart": 130,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -133700,
       38064,
       -6090.6
      ],
      [
       -133572,
       38320,
       -6166.0
      ]
     ],
     "bases": [
      "711813:Thornswood-Content.esp",
      "d93ed8:Thornswood-Content.esp"
     ],
     "people": true,
     "until": "recruited",
     "turns": [
      95,
      119
     ]
    },
    {
     "id": "road-escort",
     "name": "The road: the escort",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -165920,
       4234,
       -4520
      ],
      "reach": 450,
      "apart": 150,
      "outside": true
     },
     "points": [
      [
       -166304,
       4042,
       -4526.2
      ],
      [
       -165536,
       4170,
       -4520.4
      ],
      [
       -165984,
       4490,
       -4464.9
      ],
      [
       -166240,
       4234,
       -4525.2
      ]
     ],
     "bases": [
      "43bde:Skyrim.esm",
      "43be1:Skyrim.esm",
      "43be8:Skyrim.esm",
      "43be5:Skyrim.esm"
     ],
     "tells": "escort-dead",
     "names": [
      "Forsworn",
      "Forsworn",
      "Forsworn",
      "Forsworn"
     ]
    },
    {
     "id": "road-prisoner",
     "name": "The road: the prisoner",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -165920,
       4234,
       -4520
      ],
      "reach": 200,
      "apart": 130,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -165920,
       4106,
       -4520.4
      ]
     ],
     "bases": [
      "9be141:Thornswood-Content.esp"
     ],
     "people": true,
     "until": "road-freed",
     "turns": [
      83
     ]
    },
    {
     "id": "camp-foragers",
     "name": "The camp: Forsworn",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -165100,
       2050,
       -4500
      ],
      "reach": 650,
      "apart": 150,
      "outside": true
     },
     "points": [
      [
       -165484,
       1858,
       -4526.4
      ],
      [
       -165356,
       1602,
       -4525.5
      ],
      [
       -164908,
       1602,
       -4503.8
      ],
      [
       -164716,
       2370,
       -4489.4
      ],
      [
       -165164,
       2370,
       -4516.2
      ],
      [
       -165100,
       2690,
       -4511.6
      ],
      [
       -164908,
       1858,
       -4505.6
      ]
     ],
     "bases": [
      "43bdf:Skyrim.esm",
      "43be0:Skyrim.esm",
      "43be2:Skyrim.esm",
      "43be9:Skyrim.esm",
      "43be4:Skyrim.esm",
      "43be6:Skyrim.esm",
      "43bec:Skyrim.esm"
     ],
     "watch": true,
     "names": [
      "Forsworn Forager",
      "Forsworn Forager",
      "Forsworn Forager",
      "Forsworn Forager",
      "Forsworn Forager",
      "Forsworn Forager",
      "Forsworn Forager"
     ]
    },
    {
     "id": "camp-bandits",
     "name": "The camp: bandits",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -165100,
       2050,
       -4500
      ],
      "reach": 750,
      "apart": 150,
      "outside": true
     },
     "points": [
      [
       -165036,
       2178,
       -4511.8
      ],
      [
       -164780,
       2178,
       -4492.4
      ],
      [
       -165292,
       2178,
       -4520.3
      ],
      [
       -165100,
       1922,
       -4517.9
      ],
      [
       -164652,
       2562,
       -4497.4
      ]
     ],
     "bases": [
      "39cf5:Skyrim.esm",
      "39cf9:Skyrim.esm",
      "3cf5e:Skyrim.esm",
      "37bfe:Skyrim.esm",
      "37bff:Skyrim.esm"
     ],
     "watch": true
    },
    {
     "id": "camp-prisoner",
     "name": "The camp: the prisoner",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -165100,
       2050,
       -4500
      ],
      "reach": 300,
      "apart": 130,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -165164,
       2050,
       -4517.9
      ]
     ],
     "bases": [
      "c22d7b:Thornswood-Content.esp"
     ],
     "people": true,
     "until": "camp-freed",
     "turns": [
      318
     ]
    },
    {
     "id": "stable-guard",
     "name": "The stables: the guard",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -170821,
       6485,
       -3961
      ],
      "reach": 350,
      "apart": 150,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -170693,
       6357,
       -3985.9
      ]
     ],
     "bases": [
      "44259:Skyrim.esm"
     ],
     "tells": "stable-clear",
     "names": [
      "Forsworn"
     ]
    },
    {
     "id": "stable-hand",
     "name": "The stables: the hand",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -170821,
       6485,
       -3961
      ],
      "reach": 300,
      "apart": 130,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -170821,
       6229,
       -3994.8
      ]
     ],
     "bases": [
      "d93f42:Thornswood-Content.esp"
     ],
     "people": true,
     "turns": [
      0
     ]
    },
    {
     "id": "patrol-stables",
     "name": "The walls: a patrol by the stables",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -168719,
       6383,
       -4067
      ],
      "reach": 600,
      "apart": 150,
      "outside": true
     },
     "points": [
      [
       -168591,
       6447,
       -4062.6
      ],
      [
       -169103,
       6191,
       -4062.7
      ],
      [
       -168271,
       6127,
       -4103.1
      ],
      [
       -168271,
       6703,
       -4070.4
      ],
      [
       -169103,
       6767,
       -4058.5
      ],
      [
       -168911,
       6063,
       -4067.5
      ]
     ],
     "bases": [
      "43bdd:Skyrim.esm",
      "43bde:Skyrim.esm",
      "43be0:Skyrim.esm",
      "43be7:Skyrim.esm",
      "43be4:Skyrim.esm",
      "43bed:Skyrim.esm"
     ],
     "tells": "patrol-dead",
     "names": [
      "Forsworn",
      "Forsworn",
      "Forsworn",
      "Forsworn",
      "Forsworn",
      "Forsworn"
     ]
    },
    {
     "id": "patrol-gate",
     "name": "The walls: a patrol below the gate",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -171562,
       3925,
       -4001
      ],
      "reach": 500,
      "apart": 150,
      "outside": true
     },
     "points": [
      [
       -171498,
       3925,
       -4006.4
      ],
      [
       -171434,
       4309,
       -3933.4
      ],
      [
       -171754,
       3989,
       -3974.3
      ],
      [
       -171498,
       4117,
       -3959.2
      ],
      [
       -171946,
       3605,
       -4082.9
      ]
     ],
     "bases": [
      "43bdf:Skyrim.esm",
      "43be1:Skyrim.esm",
      "43be2:Skyrim.esm",
      "43be8:Skyrim.esm",
      "43be5:Skyrim.esm"
     ],
     "until": "ballistas-turned",
     "names": [
      "Forsworn",
      "Forsworn",
      "Forsworn",
      "Forsworn",
      "Forsworn"
     ]
    },
    {
     "id": "ballistas",
     "name": "The walls: two dwarven ballistas",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -170331,
       4605,
       -4014
      ],
      "reach": 350,
      "apart": 300,
      "outside": true
     },
     "points": [
      [
       -170395,
       4477,
       -4055.2
      ],
      [
       -170139,
       4861,
       -4095.9
      ]
     ],
     "bases": [
      "33252:Dragonborn.esm",
      "33252:Dragonborn.esm"
     ],
     "until": "ballistas-out",
     "tells": "ballistas-off"
    },
    {
     "id": "ready",
     "name": "Those who wait at the hidden way",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -172951,
       7637,
       -3333
      ],
      "reach": 450,
      "apart": 130,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -172951,
       7637,
       -3326.9
      ],
      [
       -173015,
       7509,
       -3297.9
      ]
     ],
     "bases": [
      "711813:Thornswood-Content.esp",
      "d93ed8:Thornswood-Content.esp"
     ],
     "people": true,
     "when": "recruited",
     "until": "won",
     "turns": [
      63,
      49
     ]
    },
    {
     "id": "ready-prisoner",
     "name": "The freed prisoner, waiting with them",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -172951,
       7637,
       -3333
      ],
      "reach": 450,
      "apart": 130,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -173079,
       7637,
       -3291.5
      ]
     ],
     "bases": [
      "c22d7b:Thornswood-Content.esp"
     ],
     "people": true,
     "when": "camp-freed",
     "until": "won",
     "turns": [
      73
     ]
    },
    {
     "id": "streets-gate",
     "name": "The streets: looters at the gate",
     "world": "16d71:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -173897,
       5595,
       -3373
      ],
      "reach": 500,
      "apart": 150,
      "outside": true
     },
     "points": [
      [
       -173769,
       5339,
       -3395.9
      ],
      [
       -174345,
       5531,
       -3363.1
      ],
      [
       -173833,
       5979,
       -3339.0
      ],
      [
       -173961,
       5403,
       -3387.5
      ],
      [
       -173769,
       5147,
       -3410.2
      ]
     ],
     "bases": [
      "44256:Skyrim.esm",
      "44257:Skyrim.esm",
      "4425a:Skyrim.esm",
      "4425f:Skyrim.esm",
      "4425c:Skyrim.esm"
     ],
     "watch": true,
     "until": "they-leave",
     "names": [
      "Forsworn Looter",
      "Forsworn Looter",
      "Forsworn Looter",
      "Forsworn Looter",
      "Forsworn Looter"
     ]
    },
    {
     "id": "streets-south",
     "name": "The streets: foragers, south",
     "world": "16d71:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -173792,
       4258,
       -3559
      ],
      "reach": 500,
      "apart": 150,
      "outside": true
     },
     "points": [
      [
       -173408,
       4130,
       -3636.6
      ],
      [
       -173472,
       4642,
       -3512.3
      ],
      [
       -173920,
       4130,
       -3570.5
      ],
      [
       -173984,
       3938,
       -3552.5
      ],
      [
       -173344,
       4450,
       -3562.5
      ]
     ],
     "bases": [
      "43bdd:Skyrim.esm",
      "43be0:Skyrim.esm",
      "43be1:Skyrim.esm",
      "43be7:Skyrim.esm",
      "43be5:Skyrim.esm"
     ],
     "watch": true,
     "until": "foragers-out",
     "names": [
      "Forsworn Forager",
      "Forsworn Forager",
      "Forsworn Forager",
      "Forsworn Forager",
      "Forsworn Forager"
     ]
    },
    {
     "id": "streets-smelter",
     "name": "The streets: pillagers at the smelter",
     "world": "16d71:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -172915,
       2683,
       -3873
      ],
      "reach": 500,
      "apart": 150,
      "outside": true
     },
     "points": [
      [
       -172851,
       2875,
       -3864.1
      ],
      [
       -172659,
       2939,
       -3851.1
      ],
      [
       -172915,
       2555,
       -3851.6
      ],
      [
       -173043,
       2811,
       -3871.1
      ],
      [
       -172787,
       3131,
       -3858.4
      ]
     ],
     "bases": [
      "44258:Skyrim.esm",
      "44259:Skyrim.esm",
      "4425b:Skyrim.esm",
      "44260:Skyrim.esm",
      "4425d:Skyrim.esm"
     ],
     "until": "they-leave",
     "names": [
      "Forsworn Pillager",
      "Forsworn Pillager",
      "Forsworn Pillager",
      "Forsworn Pillager",
      "Forsworn Pillager"
     ]
    },
    {
     "id": "streets-riverside",
     "name": "The streets: pillagers at the river",
     "world": "16d71:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -176048,
       2942,
       -3311
      ],
      "reach": 500,
      "apart": 150,
      "outside": true
     },
     "points": [
      [
       -175664,
       3070,
       -3365.1
      ],
      [
       -176240,
       2878,
       -3310.5
      ],
      [
       -175984,
       3006,
       -3311.9
      ],
      [
       -176176,
       3390,
       -3108.0
      ],
      [
       -176048,
       2750,
       -3276.2
      ]
     ],
     "bases": [
      "44256:Skyrim.esm",
      "4425a:Skyrim.esm",
      "4425b:Skyrim.esm",
      "44261:Skyrim.esm",
      "4425e:Skyrim.esm"
     ],
     "until": "they-leave",
     "names": [
      "Forsworn Pillager",
      "Forsworn Pillager",
      "Forsworn Pillager",
      "Forsworn Pillager",
      "Forsworn Pillager"
     ]
    },
    {
     "id": "streets-treasury",
     "name": "The streets: looters at the treasury",
     "world": "16d71:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -176427,
       5774,
       -3001
      ],
      "reach": 500,
      "apart": 150,
      "outside": true
     },
     "points": [
      [
       -176683,
       5710,
       -3000.0
      ],
      [
       -176107,
       5774,
       -3112.0
      ],
      [
       -176875,
       5966,
       -2982.9
      ],
      [
       -175979,
       5838,
       -3161.3
      ],
      [
       -176427,
       5710,
       -3000.2
      ]
     ],
     "bases": [
      "44257:Skyrim.esm",
      "44258:Skyrim.esm",
      "44259:Skyrim.esm",
      "4425f:Skyrim.esm",
      "4425e:Skyrim.esm"
     ],
     "until": "they-leave",
     "names": [
      "Forsworn Looter",
      "Forsworn Looter",
      "Forsworn Looter",
      "Forsworn Looter",
      "Forsworn Looter"
     ]
    },
    {
     "id": "streets-ravagers",
     "name": "The streets: ravagers below the keep",
     "world": "16d71:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -175763,
       3867,
       -2731
      ],
      "reach": 600,
      "apart": 150,
      "outside": true
     },
     "points": [
      [
       -176019,
       3803,
       -2728.9
      ],
      [
       -175891,
       4059,
       -2732.0
      ],
      [
       -175763,
       3803,
       -2732.0
      ],
      [
       -175763,
       3547,
       -2913.3
      ],
      [
       -175507,
       3867,
       -2593.0
      ]
     ],
     "bases": [
      "f9617:Skyrim.esm",
      "f9617:Skyrim.esm",
      "f9618:Skyrim.esm",
      "f9617:Skyrim.esm",
      "f9618:Skyrim.esm"
     ],
     "until": "they-leave",
     "names": [
      "Forsworn Ravager",
      "Forsworn Ravager",
      "Forsworn Ravager",
      "Forsworn Ravager",
      "Forsworn Ravager"
     ]
    },
    {
     "id": "streets-thugs",
     "name": "The streets: thugs at the upper houses",
     "world": "16d71:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -175437,
       6399,
       -2723
      ],
      "reach": 600,
      "apart": 150,
      "outside": true
     },
     "points": [
      [
       -175245,
       6463,
       -2563.5
      ],
      [
       -175117,
       6207,
       -2796.7
      ],
      [
       -175821,
       6207,
       -2796.7
      ],
      [
       -175309,
       6207,
       -2795.6
      ],
      [
       -175117,
       6015,
       -2796.5
      ]
     ],
     "bases": [
      "3cf5d:Skyrim.esm",
      "3de54:Skyrim.esm",
      "3cf5e:Skyrim.esm",
      "39d00:Skyrim.esm",
      "39d05:Skyrim.esm"
     ],
     "names": [
      "Bandit Thug",
      "Bandit Thug",
      "Bandit Thug",
      "Bandit Thug",
      "Bandit Thug"
     ]
    },
    {
     "id": "alarm-north",
     "name": "Once somebody is seen: foragers, north",
     "world": "16d71:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -174410,
       7015,
       -3153
      ],
      "reach": 500,
      "apart": 150,
      "outside": true
     },
     "points": [
      [
       -174410,
       7015,
       -3153.4
      ],
      [
       -174090,
       7143,
       -3104.0
      ],
      [
       -174538,
       6567,
       -2881.2
      ],
      [
       -174218,
       6759,
       -3236.3
      ]
     ],
     "bases": [
      "43bde:Skyrim.esm",
      "43be2:Skyrim.esm",
      "43be8:Skyrim.esm",
      "43be4:Skyrim.esm"
     ],
     "when": "alarm",
     "until": "foragers-out",
     "names": [
      "Forsworn Forager",
      "Forsworn Forager",
      "Forsworn Forager",
      "Forsworn Forager"
     ]
    },
    {
     "id": "alarm-south",
     "name": "Once somebody is seen: foragers, south",
     "world": "16d71:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -176019,
       1582,
       -3311
      ],
      "reach": 500,
      "apart": 150,
      "outside": true
     },
     "points": [
      [
       -175699,
       1518,
       -3313.1
      ],
      [
       -175955,
       1390,
       -3207.1
      ],
      [
       -175891,
       1774,
       -3312.0
      ],
      [
       -176275,
       1454,
       -2978.6
      ]
     ],
     "bases": [
      "43bdf:Skyrim.esm",
      "43be1:Skyrim.esm",
      "43be9:Skyrim.esm",
      "43be6:Skyrim.esm"
     ],
     "when": "alarm",
     "until": "foragers-out",
     "names": [
      "Forsworn Forager",
      "Forsworn Forager",
      "Forsworn Forager",
      "Forsworn Forager"
     ]
    },
    {
     "id": "keep-hall",
     "name": "Understone Keep: the hall",
     "world": "16df2:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -1922,
       1143,
       6353
      ],
      "reach": 700,
      "apart": 150
     },
     "points": [
      [
       -2050,
       631,
       6389.3
      ],
      [
       -1538,
       1463,
       6482.0
      ],
      [
       -2050,
       823,
       6386.9
      ],
      [
       -1282,
       1143,
       6355.8
      ],
      [
       -1538,
       1079,
       6358.6
      ]
     ],
     "bases": [
      "44269:Skyrim.esm",
      "4426b:Skyrim.esm",
      "4426d:Skyrim.esm",
      "44272:Skyrim.esm",
      "4426f:Skyrim.esm"
     ],
     "until": "they-leave",
     "names": [
      "Forsworn",
      "Forsworn",
      "Forsworn",
      "Forsworn",
      "Forsworn"
     ]
    },
    {
     "id": "keep-throne",
     "name": "Understone Keep: the throne guard",
     "world": "16df2:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -2012,
       3165,
       6880
      ],
      "reach": 600,
      "apart": 150
     },
     "points": [
      [
       -2140,
       3357,
       6977.1
      ],
      [
       -2076,
       3037,
       6888.7
      ],
      [
       -2396,
       2717,
       6880.2
      ],
      [
       -1948,
       2653,
       6880.0
      ]
     ],
     "bases": [
      "44268:Skyrim.esm",
      "4426c:Skyrim.esm",
      "44271:Skyrim.esm",
      "4426e:Skyrim.esm"
     ],
     "until": "they-leave",
     "names": [
      "Forsworn",
      "Forsworn",
      "Forsworn",
      "Forsworn"
     ]
    },
    {
     "id": "keep-shaman",
     "name": "Understone Keep: a shaman",
     "world": "16df2:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -2009,
       2158,
       6845
      ],
      "reach": 450,
      "apart": 150
     },
     "points": [
      [
       -2137,
       2286,
       6879.0
      ]
     ],
     "bases": [
      "44265:Skyrim.esm"
     ],
     "until": "they-leave",
     "names": [
      "Forsworn Shaman"
     ]
    },
    {
     "id": "rhorik",
     "name": "Understone Keep: the first Briarheart",
     "world": "16df2:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -1922,
       1143,
       6353
      ],
      "reach": 350,
      "apart": 150,
      "first": true
     },
     "points": [
      [
       -1922,
       1143,
       6353.3
      ]
     ],
     "bases": [
      "442df:Skyrim.esm"
     ],
     "tells": "rhorik-dead",
     "names": [
      "Rhorik Briar-Born"
     ]
    },
    {
     "id": "maeric",
     "name": "Understone Keep: the leader, before he is answered",
     "world": "16df2:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -2012,
       3165,
       6880
      ],
      "reach": 250,
      "apart": 130,
      "first": true
     },
     "points": [
      [
       -2012,
       3165,
       6880.7
      ]
     ],
     "bases": [
      "63cf18:Thornswood-Content.esp"
     ],
     "people": true,
     "until": "maeric-answered",
     "turns": [
      180
     ]
    },
    {
     "id": "maeric-fight",
     "name": "Understone Keep: the leader, if it comes to a fight",
     "world": "16df2:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -2012,
       3165,
       6880
      ],
      "reach": 250,
      "apart": 150,
      "first": true
     },
     "points": [
      [
       -1948,
       3293,
       6935.3
      ]
     ],
     "bases": [
      "442e5:Skyrim.esm"
     ],
     "when": "maeric-fights",
     "tells": "maeric-dead",
     "names": [
      "Maeric Blood-Reed"
     ]
    },
    {
     "id": "maeric-peace",
     "name": "Understone Keep: the leader, if a settlement is made",
     "world": "16df2:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -2012,
       3165,
       6880
      ],
      "reach": 250,
      "apart": 130,
      "first": true
     },
     "points": [
      [
       -2140,
       3229,
       6892.7
      ]
     ],
     "bases": [
      "c00892:Thornswood-Content.esp"
     ],
     "people": true,
     "when": "settlement",
     "turns": [
      173
     ]
    },
    {
     "id": "keep-apprentices",
     "name": "The wizards' quarters: apprentices",
     "world": "30313:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       3721,
       -3953,
       130
      ],
      "reach": 700,
      "apart": 150
     },
     "points": [
      [
       4169,
       -3441,
       208.3
      ],
      [
       3913,
       -4529,
       128.5
      ],
      [
       3081,
       -4209,
       208.1
      ]
     ],
     "bases": [
      "551b2:Skyrim.esm",
      "551b3:Skyrim.esm",
      "551b6:Skyrim.esm"
     ],
     "names": [
      "Apprentice Necromancer",
      "Apprentice Necromancer",
      "Apprentice Necromancer"
     ]
    },
    {
     "id": "hroldis",
     "name": "The Temple of Dibella: the first hagraven",
     "world": "3ea9d:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -1844,
       -2606,
       -761
      ],
      "reach": 500,
      "apart": 150,
      "first": true
     },
     "points": [
      [
       -1844,
       -2606,
       -761.6
      ]
     ],
     "bases": [
      "23ab0:Skyrim.esm"
     ],
     "tells": "hroldis-dead",
     "names": [
      "Mother Hroldis"
     ]
    },
    {
     "id": "temple-witches",
     "name": "The Temple of Dibella: witches",
     "world": "16df3:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -1825,
       818,
       83
      ],
      "reach": 600,
      "apart": 150
     },
     "points": [
      [
       -2017,
       626,
       80.4
      ],
      [
       -2017,
       946,
       75.7
      ],
      [
       -1569,
       562,
       73.9
      ],
      [
       -1825,
       882,
       82.5
      ]
     ],
     "bases": [
      "74f7b:Skyrim.esm",
      "74f78:Skyrim.esm",
      "74f82:Skyrim.esm",
      "74f79:Skyrim.esm"
     ],
     "names": [
      "Witch",
      "Witch",
      "Witch",
      "Witch"
     ]
    },
    {
     "id": "temple-hags",
     "name": "The Temple of Dibella: hags and a shaman",
     "world": "3ea9d:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -1919,
       -8,
       -573
      ],
      "reach": 600,
      "apart": 150
     },
     "points": [
      [
       -1919,
       -392,
       -576.0
      ],
      [
       -2047,
       -200,
       -566.6
      ],
      [
       -1535,
       376,
       -511.8
      ]
     ],
     "bases": [
      "74f8f:Skyrim.esm",
      "74f8d:Skyrim.esm",
      "44266:Skyrim.esm"
     ],
     "names": [
      "Hag",
      "Hag",
      "Forsworn Shaman"
     ]
    },
    {
     "id": "claren",
     "name": "The Silver-Blood Inn: the bandit chief",
     "world": "16dfe:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -5922,
       -1207,
       -10
      ],
      "reach": 350,
      "apart": 150,
      "first": true
     },
     "points": [
      [
       -5794,
       -1335,
       -8.0
      ]
     ],
     "bases": [
      "6003c3:Thornswood-Content.esp"
     ],
     "tells": "claren-dead"
    },
    {
     "id": "inn-bandits",
     "name": "The Silver-Blood Inn: bandits",
     "world": "16dfe:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -5922,
       -1207,
       -10
      ],
      "reach": 800,
      "apart": 130
     },
     "points": [
      [
       -6562,
       -951,
       144.0
      ],
      [
       -5218,
       -1527,
       -10.9
      ],
      [
       -5538,
       -1463,
       -8.0
      ],
      [
       -6434,
       -1719,
       -11.6
      ],
      [
       -5666,
       -1911,
       -12.9
      ]
     ],
     "bases": [
      "39cf7:Skyrim.esm",
      "39cfa:Skyrim.esm",
      "3cf5c:Skyrim.esm",
      "37c00:Skyrim.esm",
      "39d33:Skyrim.esm"
     ]
    },
    {
     "id": "gathrik",
     "name": "The treasury: the mercenary leader",
     "world": "16e00:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -5968,
       -1428,
       -15
      ],
      "reach": 500,
      "apart": 150,
      "first": true
     },
     "points": [
      [
       -5968,
       -1428,
       -16.0
      ]
     ],
     "bases": [
      "3def8:Skyrim.esm"
     ],
     "until": "they-leave",
     "names": [
      "Gathrik Stone-Fist"
     ]
    },
    {
     "id": "mercenaries",
     "name": "The treasury: mercenaries",
     "world": "16e00:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -5968,
       -1428,
       -15
      ],
      "reach": 800,
      "apart": 130
     },
     "points": [
      [
       -6160,
       -1300,
       -16.0
      ],
      [
       -5200,
       -1236,
       -16.0
      ],
      [
       -6160,
       -724,
       78.0
      ],
      [
       -5584,
       -1940,
       128.2
      ]
     ],
     "bases": [
      "39d09:Skyrim.esm",
      "39d0c:Skyrim.esm",
      "39d07:Skyrim.esm",
      "37c31:Skyrim.esm"
     ],
     "until": "mercs-out",
     "names": [
      "Mercenary",
      "Mercenary",
      "Mercenary",
      "Mercenary"
     ]
    },
    {
     "id": "briarheart-two",
     "name": "The Abandoned House: the second Briarheart",
     "world": "18be9:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -908,
       2081,
       -598
      ],
      "reach": 500,
      "apart": 150,
      "first": true
     },
     "points": [
      [
       -908,
       2081,
       -598.0
      ]
     ],
     "bases": [
      "442de:Skyrim.esm"
     ],
     "tells": "second-dead",
     "names": [
      "Forsworn Briarheart"
     ]
    },
    {
     "id": "house-necromancers",
     "name": "The Abandoned House: necromancers",
     "world": "18be9:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -2820,
       1798,
       -398
      ],
      "reach": 900,
      "apart": 150
     },
     "points": [
      [
       -2756,
       1350,
       -386.8
      ],
      [
       -2692,
       1798,
       -400.0
      ],
      [
       -3332,
       1862,
       -270.2
      ]
     ],
     "bases": [
      "e103a:Skyrim.esm",
      "551be:Skyrim.esm",
      "551bb:Skyrim.esm"
     ],
     "names": [
      "Master Necromancer",
      "Necromage",
      "Necromage"
     ]
    },
    {
     "id": "house-apprentices",
     "name": "The Abandoned House: apprentices",
     "world": "18be9:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -4026,
       1482,
       -206
      ],
      "reach": 700,
      "apart": 150
     },
     "points": [
      [
       -3642,
       1226,
       -206.5
      ],
      [
       -4026,
       1738,
       -206.7
      ]
     ],
     "bases": [
      "551b7:Skyrim.esm",
      "551b2:Skyrim.esm"
     ],
     "names": [
      "Apprentice Necromancer",
      "Apprentice Necromancer"
     ]
    },
    {
     "id": "valthume",
     "name": "Cidhna Mine: the second hagraven",
     "world": "16203:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -3594,
       -4242,
       -305
      ],
      "reach": 500,
      "apart": 150,
      "first": true
     },
     "points": [
      [
       -3594,
       -4242,
       -305.3
      ]
     ],
     "bases": [
      "23ab0:Skyrim.esm"
     ],
     "tells": "valthume-dead",
     "names": [
      "Valthume the Hollow"
     ]
    },
    {
     "id": "briarheart-three",
     "name": "Cidhna Mine: the third Briarheart",
     "world": "16203:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -2922,
       -861,
       -73
      ],
      "reach": 500,
      "apart": 150,
      "first": true
     },
     "points": [
      [
       -2922,
       -861,
       -73.6
      ]
     ],
     "bases": [
      "442dd:Skyrim.esm"
     ],
     "tells": "third-dead",
     "names": [
      "Forsworn Briarheart"
     ]
    },
    {
     "id": "mine-witches",
     "name": "Cidhna Mine: witches",
     "world": "16203:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -3341,
       -3250,
       -178
      ],
      "reach": 700,
      "apart": 150
     },
     "points": [
      [
       -3533,
       -3762,
       -286.3
      ],
      [
       -3213,
       -3186,
       -167.1
      ],
      [
       -2829,
       -3058,
       -155.9
      ]
     ],
     "bases": [
      "74f7a:Skyrim.esm",
      "74f80:Skyrim.esm",
      "74f7c:Skyrim.esm"
     ],
     "names": [
      "Witch",
      "Witch",
      "Witch"
     ]
    },
    {
     "id": "mine-hags",
     "name": "Cidhna Mine: hags and a shaman",
     "world": "16203:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -2959,
       -1902,
       -76
      ],
      "reach": 800,
      "apart": 150
     },
     "points": [
      [
       -3023,
       -1198,
       -83.8
      ],
      [
       -3087,
       -1518,
       -75.2
      ],
      [
       -3087,
       -1838,
       -66.1
      ]
     ],
     "bases": [
      "74f91:Skyrim.esm",
      "74f8a:Skyrim.esm",
      "44267:Skyrim.esm"
     ],
     "names": [
      "Hag",
      "Hag",
      "Forsworn Shaman"
     ]
    },
    {
     "id": "mine-prisoners",
     "name": "Cidhna Mine: the prisoners",
     "world": "16203:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -5361,
       -1660,
       -185
      ],
      "reach": 700,
      "apart": 130,
      "first": true
     },
     "points": [
      [
       -5361,
       -1660,
       -185.1
      ],
      [
       -5297,
       -1788,
       -178.9
      ],
      [
       -5489,
       -1596,
       -183.5
      ]
     ],
     "bases": [
      "a6ec06:Thornswood-Content.esp",
      "9a3294:Thornswood-Content.esp",
      "6b8657:Thornswood-Content.esp"
     ],
     "people": true,
     "until": "prisoners-freed",
     "turns": [
      92,
      86,
      94
     ]
    },
    {
     "id": "warrens-outlaws",
     "name": "The Warrens: outlaws",
     "world": "16d72:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -4146,
       -1583,
       -542
      ],
      "reach": 1300,
      "apart": 150
     },
     "points": [
      [
       -4338,
       -815,
       -540.1
      ],
      [
       -4018,
       -2031,
       -535.5
      ],
      [
       -4082,
       -1583,
       -543.7
      ],
      [
       -3186,
       -1455,
       -541.2
      ],
      [
       -3570,
       -1007,
       -547.2
      ],
      [
       -4338,
       -2671,
       -538.1
      ]
     ],
     "bases": [
      "39cf6:Skyrim.esm",
      "39cf8:Skyrim.esm",
      "3cf5d:Skyrim.esm",
      "3de53:Skyrim.esm",
      "37c06:Skyrim.esm",
      "39d66:Skyrim.esm"
     ],
     "until": "outlaws-gone",
     "names": [
      "Bandit Outlaw",
      "Bandit Outlaw",
      "Bandit Outlaw",
      "Bandit Outlaw",
      "Bandit Outlaw",
      "Bandit Outlaw"
     ]
    },
    {
     "id": "warrens-uneasy",
     "name": "The Warrens: an outlaw who has had enough",
     "world": "16d72:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -3213,
       -954,
       -536
      ],
      "reach": 350,
      "apart": 130,
      "first": true
     },
     "points": [
      [
       -3213,
       -954,
       -536.4
      ]
     ],
     "bases": [
      "d67dfe:Thornswood-Content.esp"
     ],
     "people": true,
     "until": "outlaws-gone",
     "turns": [
      236
     ]
    },
    {
     "id": "tower-marauders",
     "name": "The Guard Tower: marauders",
     "world": "16df4:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -1399,
       -547,
       64
      ],
      "reach": 700,
      "apart": 150
     },
     "points": [
      [
       -951,
       -419,
       64.9
      ],
      [
       -1591,
       -419,
       65.5
      ],
      [
       -1271,
       -355,
       64.0
      ]
     ],
     "bases": [
      "39d0b:Skyrim.esm",
      "3de5e:Skyrim.esm",
      "37c33:Skyrim.esm"
     ],
     "tells": "tower-clear",
     "names": [
      "Bandit Marauder",
      "Bandit Marauder",
      "Bandit Marauder"
     ]
    },
    {
     "id": "blacksmith",
     "name": "The Guard Tower: the blacksmith",
     "world": "16df4:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -1287,
       -1001,
       64
      ],
      "reach": 350,
      "apart": 130,
      "first": true
     },
     "points": [
      [
       -1287,
       -1001,
       64.0
      ]
     ],
     "bases": [
      "bbccc1:Thornswood-Content.esp"
     ],
     "people": true,
     "until": "smith-freed",
     "turns": [
      297
     ]
    },
    {
     "id": "siora",
     "name": "The Hall of the Dead: Siora",
     "world": "23fd4:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       2958,
       1738,
       306
      ],
      "reach": 350,
      "apart": 130,
      "first": true
     },
     "points": [
      [
       2958,
       1738,
       306.4
      ]
     ],
     "bases": [
      "807a55:Thornswood-Content.esp"
     ],
     "people": true,
     "until": "siora-gone",
     "turns": [
      285
     ]
    },
    {
     "id": "defector",
     "name": "The smelter overseer's house: a defector",
     "world": "16df5:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -1908,
       -371,
       64
      ],
      "reach": 200,
      "apart": 130,
      "first": true
     },
     "points": [
      [
       -1908,
       -371,
       64.0
      ]
     ],
     "bases": [
      "d89b4f:Thornswood-Content.esp"
     ],
     "people": true,
     "until": "foragers-gone",
     "turns": [
      184
     ]
    },
    {
     "id": "uneasy-sellsword",
     "name": "Arnleif and Sons: a sellsword who has had enough",
     "world": "16dff:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       366,
       1541,
       -62
      ],
      "reach": 200,
      "apart": 130,
      "first": true
     },
     "points": [
      [
       366,
       1541,
       -62.4
      ]
     ],
     "bases": [
      "cf63a7:Thornswood-Content.esp"
     ],
     "people": true,
     "until": "mercs-gone",
     "turns": [
      199
     ]
    },
    {
     "id": "knows-tavern",
     "name": "Arnleif and Sons: who knows the tavern",
     "world": "16dff:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       527,
       2263,
       0
      ],
      "reach": 300,
      "apart": 130,
      "first": true
     },
     "points": [
      [
       527,
       2263,
       0.3
      ]
     ],
     "bases": [
      "ac9d3d:Thornswood-Content.esp"
     ],
     "people": true,
     "turns": [
      219
     ]
    },
    {
     "id": "trading-house",
     "name": "Arnleif and Sons: those who hide there",
     "world": "16dff:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -224,
       2253,
       0
      ],
      "reach": 350,
      "apart": 130,
      "first": true
     },
     "points": [
      [
       -224,
       2253,
       0.0
      ],
      [
       -352,
       2445,
       0.0
      ]
     ],
     "bases": [
      "69a868:Thornswood-Content.esp",
      "cd95e0:Thornswood-Content.esp"
     ],
     "people": true,
     "turns": [
      152,
      151
     ]
    },
    {
     "id": "knows-temple",
     "name": "Ogmund's house: who knows the temple",
     "world": "16dfc:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       1685,
       -410,
       0
      ],
      "reach": 250,
      "apart": 130,
      "first": true
     },
     "points": [
      [
       1685,
       -410,
       0.1
      ]
     ],
     "bases": [
      "c68fff:Thornswood-Content.esp"
     ],
     "people": true,
     "turns": [
      180
     ]
    },
    {
     "id": "knows-house",
     "name": "Endon's house: who knows the empty house",
     "world": "16dfd:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       1968,
       927,
       0
      ],
      "reach": 250,
      "apart": 130,
      "first": true
     },
     "points": [
      [
       1968,
       927,
       -0.0
      ]
     ],
     "bases": [
      "7b59c7:Thornswood-Content.esp"
     ],
     "people": true,
     "turns": [
      168
     ]
    },
    {
     "id": "endons",
     "name": "Endon's house: the rest of them",
     "world": "16dfd:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       2216,
       55,
       1
      ],
      "reach": 450,
      "apart": 130,
      "first": true
     },
     "points": [
      [
       2216,
       55,
       1.9
      ],
      [
       1832,
       -9,
       64.0
      ],
      [
       2152,
       183,
       0.8
      ]
     ],
     "bases": [
      "8021a4:Thornswood-Content.esp",
      "ac9d3d:Thornswood-Content.esp",
      "d960b4:Thornswood-Content.esp"
     ],
     "people": true,
     "turns": [
      176,
      126,
      170
     ]
    },
    {
     "id": "knows-mine",
     "name": "The Hag's Cure: who knows the mine",
     "world": "16df6:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       187,
       1011,
       -111
      ],
      "reach": 350,
      "apart": 130,
      "first": true
     },
     "points": [
      [
       187,
       1011,
       -111.8
      ]
     ],
     "bases": [
      "873c15:Thornswood-Content.esp"
     ],
     "people": true,
     "turns": [
      186
     ]
    },
    {
     "id": "cure",
     "name": "The Hag's Cure: those who hide there",
     "world": "16df6:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       955,
       690,
       64
      ],
      "reach": 300,
      "apart": 130,
      "first": true
     },
     "points": [
      [
       955,
       690,
       64.2
      ]
     ],
     "bases": [
      "aa4286:Thornswood-Content.esp"
     ],
     "people": true,
     "turns": [
      293
     ]
    },
    {
     "id": "nepos",
     "name": "Nepos's house: those who serve on",
     "world": "16dfb:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -1821,
       500,
       147
      ],
      "reach": 600,
      "apart": 130,
      "first": true
     },
     "points": [
      [
       -1821,
       500,
       147.9
      ],
      [
       -1949,
       564,
       144.1
      ],
      [
       -1885,
       -12,
       64.0
      ],
      [
       -2269,
       628,
       142.6
      ]
     ],
     "bases": [
      "873c15:Thornswood-Content.esp",
      "cd95e0:Thornswood-Content.esp",
      "aa4286:Thornswood-Content.esp",
      "79edbb:Thornswood-Content.esp"
     ],
     "people": true,
     "turns": [
      180,
      172,
      170,
      155
     ]
    },
    {
     "id": "talos",
     "name": "The Shrine of Talos: those who pray",
     "world": "16df7:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       985,
       -503,
       66
      ],
      "reach": 600,
      "apart": 130,
      "first": true
     },
     "points": [
      [
       985,
       -503,
       66.5
      ],
      [
       1433,
       -247,
       70.4
      ],
      [
       1113,
       -567,
       65.7
      ],
      [
       793,
       9,
       66.5
      ],
      [
       1113,
       -823,
       105.6
      ]
     ],
     "bases": [
      "69a868:Thornswood-Content.esp",
      "aa4286:Thornswood-Content.esp",
      "c68fff:Thornswood-Content.esp",
      "8021a4:Thornswood-Content.esp",
      "ac9d3d:Thornswood-Content.esp"
     ],
     "people": true,
     "turns": [
      42,
      273,
      19,
      120,
      11
     ]
    }
   ]
  },
  {
   "id": "held-riften",
   "name": "Riften held by the Black-Briar group",
   "about": "The Black-Briar group holds Riften with hired muscle in its streets, Mistveil Keep and the Bee and Barb. Its own people are dead.",
   "leash": 768,
   "tier": 2,
   "takes": true,
   "bodyMinutes": 5,
   "town": {
    "worlds": [
     "16bb4:Skyrim.esm"
    ],
    "squares": {
     "3c:Skyrim.esm": [
      "41,-23",
      "41,-24",
      "42,-20",
      "42,-21",
      "42,-22",
      "42,-23",
      "43,-20",
      "43,-21",
      "43,-23",
      "48,-24",
      "48,-25"
     ]
    }
   },
   "groups": [
    {
     "id": "streets-1",
     "name": "The streets, 1",
     "world": "16bb4:Skyrim.esm",
     "from": "where the city guards of the game stood (their placed actors, cut by the catalogue)",
     "points": [
      [
       176508.5,
       -99903.2,
       11202.7
      ],
      [
       176285.6,
       -99857.6,
       11211.4
      ],
      [
       176454.4,
       -99628.0,
       11200.3
      ],
      [
       176222.1,
       -99658.0,
       11203.4
      ]
     ],
     "bases": [
      "39cf9:Skyrim.esm",
      "1bcd8:Skyrim.esm",
      "39d01:Skyrim.esm",
      "37c02:Skyrim.esm"
     ]
    },
    {
     "id": "streets-2",
     "name": "The streets, 2",
     "world": "16bb4:Skyrim.esm",
     "from": "where the city guards of the game stood (their placed actors, cut by the catalogue)",
     "points": [
      [
       177014.1,
       -98692.1,
       11187.5
      ],
      [
       176833.3,
       -98923.0,
       11195.3
      ],
      [
       177053.6,
       -99109.2,
       11204.2
      ],
      [
       176667.5,
       -99020.0,
       11187.6
      ]
     ],
     "bases": [
      "1bcd8:Skyrim.esm",
      "39d01:Skyrim.esm",
      "37c02:Skyrim.esm",
      "39d68:Skyrim.esm"
     ]
    },
    {
     "id": "streets-3",
     "name": "The streets, 3",
     "world": "16bb4:Skyrim.esm",
     "from": "where the city guards of the game stood (their placed actors, cut by the catalogue)",
     "points": [
      [
       176216.1,
       -99098.3,
       11193.3
      ],
      [
       176548.6,
       -99196.8,
       11190.1
      ],
      [
       176169.1,
       -99462.4,
       11196.3
      ],
      [
       176639.5,
       -99351.9,
       11191.6
      ]
     ],
     "bases": [
      "39d01:Skyrim.esm",
      "37c02:Skyrim.esm",
      "39d68:Skyrim.esm",
      "39cff:Skyrim.esm"
     ]
    },
    {
     "id": "riftenmistveilkeep",
     "name": "Mistveil Keep",
     "world": "16bd2:Skyrim.esm",
     "from": "where the game's own people of Mistveil Keep stood",
     "points": [
      [
       -1695.7,
       999.7,
       128.0
      ],
      [
       -1337.4,
       926.7,
       128.0
      ],
      [
       -1226.4,
       1024.0,
       128.0
      ],
      [
       -1414.2,
       795.5,
       128.0
      ]
     ],
     "bases": [
      "1bcd8:Skyrim.esm",
      "39d01:Skyrim.esm",
      "37c02:Skyrim.esm",
      "39d68:Skyrim.esm"
     ]
    },
    {
     "id": "riftenbeeandbarb",
     "name": "The Bee and Barb",
     "world": "16bdf:Skyrim.esm",
     "from": "where the game's own people of the Bee and Barb stood",
     "points": [
      [
       22.6,
       -692.7,
       63.0
      ],
      [
       268.9,
       316.0,
       64.0
      ],
      [
       693.5,
       -15.7,
       64.0
      ],
      [
       657.9,
       -214.7,
       64.0
      ]
     ],
     "bases": [
      "1bcd8:Skyrim.esm",
      "39d01:Skyrim.esm",
      "37c02:Skyrim.esm",
      "39d68:Skyrim.esm"
     ]
    },
    {
     "id": "riftentempleofmara",
     "name": "The Temple of Mara",
     "world": "16bd7:Skyrim.esm",
     "from": "where the game's own people of the Temple of Mara stood",
     "points": [
      [
       -1717.2,
       104.9,
       64.0
      ],
      [
       -1717.2,
       232.9,
       64.0
      ],
      [
       -1717.2,
       -23.1,
       64.0
      ]
     ],
     "bases": [
      "1bcd8:Skyrim.esm",
      "39d01:Skyrim.esm",
      "37c02:Skyrim.esm"
     ]
    }
   ],
   "locks": {
    "buildings": [
     "1017e9:Skyrim.esm",
     "104ba5:Skyrim.esm",
     "16bce:Skyrim.esm",
     "16bcf:Skyrim.esm",
     "16bd0:Skyrim.esm",
     "16bd1:Skyrim.esm",
     "16bd2:Skyrim.esm",
     "16bd3:Skyrim.esm",
     "16bd4:Skyrim.esm",
     "16bd5:Skyrim.esm",
     "16bd6:Skyrim.esm",
     "16bd7:Skyrim.esm",
     "16bd8:Skyrim.esm",
     "16bd9:Skyrim.esm",
     "16bda:Skyrim.esm",
     "16bdb:Skyrim.esm",
     "16bdc:Skyrim.esm",
     "16bdd:Skyrim.esm",
     "16bde:Skyrim.esm",
     "16bdf:Skyrim.esm",
     "18be0:Skyrim.esm",
     "37cc6:Skyrim.esm",
     "3b696:Skyrim.esm",
     "3b698:Skyrim.esm",
     "3b87d:Skyrim.esm",
     "422ac:Skyrim.esm",
     "45a1d:Skyrim.esm",
     "53081:Skyrim.esm",
     "78eda:Skyrim.esm",
     "89d51:Skyrim.esm",
     "98e6f:Skyrim.esm",
     "98e71:Skyrim.esm",
     "9933d:Skyrim.esm",
     "9934f:Skyrim.esm",
     "9ccdd:Skyrim.esm",
     "9ccde:Skyrim.esm",
     "9ccdf:Skyrim.esm",
     "9e578:Skyrim.esm",
     "9e57a:Skyrim.esm",
     "9e580:Skyrim.esm",
     "a1bfd:Skyrim.esm",
     "a6d8e:Skyrim.esm",
     "a8b23:Skyrim.esm",
     "a8b24:Skyrim.esm",
     "b7373:Skyrim.esm",
     "b8f39:Skyrim.esm",
     "cc527:Skyrim.esm",
     "cc530:Skyrim.esm",
     "cc531:Skyrim.esm",
     "f9046:Skyrim.esm",
     "gate:riften-main"
    ],
    "holds": [
     "riften"
    ]
   }
  },
  {
   "id": "held-falkreath",
   "name": "Falkreath held by the undead",
   "about": "The undead and the Black Worm cult hold Falkreath, the city of graves. Its own people are dead.",
   "leash": 768,
   "tier": 2,
   "takes": true,
   "bodyMinutes": 5,
   "town": {
    "worlds": [],
    "squares": {
     "3c:Skyrim.esm": [
      "-10,-23",
      "-6,-21",
      "-7,-21",
      "-7,-22",
      "-8,-21",
      "-8,-22",
      "-8,-23",
      "-9,-21",
      "-9,-22",
      "-9,-23"
     ]
    }
   },
   "groups": [
    {
     "id": "streets-1",
     "name": "The streets, 1",
     "world": "3c:Skyrim.esm",
     "from": "where the city guards of the game stood (their placed actors, cut by the catalogue)",
     "points": [
      [
       -33994.2,
       -89201.9,
       -3052.1
      ],
      [
       -33839.2,
       -89215.3,
       -3059.0
      ],
      [
       -34190.3,
       -89247.1,
       -3056.9
      ],
      [
       -33877.2,
       -89385.8,
       -3050.9
      ]
     ],
     "bases": [
      "551b0:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "5593e:Skyrim.esm",
      "2d1de:Skyrim.esm"
     ]
    },
    {
     "id": "streets-2",
     "name": "The streets, 2",
     "world": "3c:Skyrim.esm",
     "from": "where the city guards of the game stood (their placed actors, cut by the catalogue)",
     "points": [
      [
       -34253.6,
       -89534.7,
       -3021.0
      ],
      [
       -34098.9,
       -89544.4,
       -3034.8
      ],
      [
       -34357.5,
       -89367.4,
       -3052.1
      ],
      [
       -33634.9,
       -89359.9,
       -3063.2
      ]
     ],
     "bases": [
      "2d1fd:Skyrim.esm",
      "5593e:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "551b9:Skyrim.esm"
     ]
    },
    {
     "id": "falkreathjarlslonghouse",
     "name": "The Jarl's Longhouse",
     "world": "13a79:Skyrim.esm",
     "from": "where the game's own people of the Jarl's Longhouse stood",
     "points": [
      [
       -632.2,
       113.6,
       0.0
      ]
     ],
     "bases": [
      "2d1fd:Skyrim.esm"
     ]
    },
    {
     "id": "falkreathdeadmansdrink",
     "name": "Dead Man's Drink",
     "world": "3a184:Skyrim.esm",
     "from": "where the game's own people of Dead Man's Drink stood",
     "points": [
      [
       1134.4,
       -260.3,
       0.0
      ],
      [
       8.6,
       -49.4,
       0.0
      ],
      [
       -348.8,
       -99.9,
       0.0
      ]
     ],
     "bases": [
      "2d1fd:Skyrim.esm",
      "5593e:Skyrim.esm",
      "2d1de:Skyrim.esm"
     ]
    }
   ],
   "locks": {
    "buildings": [
     "13a71:Skyrim.esm",
     "13a72:Skyrim.esm",
     "13a73:Skyrim.esm",
     "13a76:Skyrim.esm",
     "13a78:Skyrim.esm",
     "13a79:Skyrim.esm",
     "3a183:Skyrim.esm",
     "3a184:Skyrim.esm",
     "ef324:Skyrim.esm",
     "ef325:Skyrim.esm"
    ],
    "holds": [
     "falkreath"
    ]
   }
  },
  {
   "id": "falkreath-cleansing",
   "name": "The Cleansing of Falkreath",
   "about": "The Storyteller's Legend: the dead hold Falkreath again. Told once, so it only goes on by its own switch. Its enemies hold the forest, the streets, the graveyard, the Longhouse and the inn, and more of them come once somebody is seen in town. Its own people are dead.",
   "leash": 1024,
   "tier": 5,
   "takes": true,
   "apart": true,
   "gold": [
    1,
    100
   ],
   "plague": true,
   "quest": {
    "least": 3,
    "ticked": true,
    "factions": [
     "Vigilants of Stendarr",
     "Dawnguard"
    ],
    "back": {
     "after": "taken",
     "until": "cleansed",
     "hours": 24
    }
   },
   "bodyMinutes": 5,
   "town": {
    "worlds": [
     "5f8000:Thornswood-Content.esp",
     "5fc000:Thornswood-Content.esp"
    ],
    "squares": {
     "3c:Skyrim.esm": [
      "-10,-23",
      "-6,-21",
      "-7,-21",
      "-7,-22",
      "-8,-21",
      "-8,-22",
      "-8,-23",
      "-9,-21",
      "-9,-22",
      "-9,-23"
     ]
    }
   },
   "locks": {
    "buildings": [
     "13a71:Skyrim.esm",
     "13a72:Skyrim.esm",
     "13a73:Skyrim.esm",
     "13a76:Skyrim.esm",
     "13a78:Skyrim.esm",
     "13a79:Skyrim.esm",
     "3a183:Skyrim.esm",
     "3a184:Skyrim.esm",
     "ef324:Skyrim.esm",
     "ef325:Skyrim.esm"
    ],
    "holds": [
     "falkreath"
    ]
   },
   "forGood": {
    "ends": "over",
    "words": [
     "The dead hold Falkreath, and a plague with them. The one who raised them is still inside.",
     "If your character dies here before the town is free, they rise as one of the dead. When it is over they are gone for good. Nobody wakes them at a temple, and they cannot be played in Skyrim again.",
     "Do you go in?"
    ],
    "doors": [
     "17638:Skyrim.esm",
     "1775f:Skyrim.esm",
     "17762:Skyrim.esm",
     "17764:Skyrim.esm",
     "17766:Skyrim.esm",
     "17768:Skyrim.esm",
     "1776a:Skyrim.esm",
     "1776e:Skyrim.esm",
     "3ef17:Skyrim.esm",
     "aed50:Skyrim.esm",
     "ef443:Skyrim.esm",
     "ef444:Skyrim.esm",
     "d26e4a:Thornswood-Content.esp",
     "80877d:Thornswood-Content.esp"
    ],
    "outside": {
     "world": "3c:Skyrim.esm",
     "pos": [
      -19320,
      -84258,
      -40
     ],
     "turn": 90
    },
    "rise": {
     "room": "5fc000:Thornswood-Content.esp",
     "stand": {
      "pos": [
       -97,
       -230,
       -216
      ],
      "turn": 90
     },
     "leader": "hall-tansing",
     "exits": [
      "5fc002:Thornswood-Content.esp",
      "5fc07b:Thornswood-Content.esp"
     ],
     "words": [
      "You rise as one of the dead, and the one who raised you keeps you close until he falls. You cannot run, you cannot hurt the dead, and what heals the living burns you.",
      "When this is over, you are gone for good."
     ]
    }
   },
   "groups": [
    {
     "id": "forest-chasers",
     "name": "The forest: what chases the two women",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -38400,
       -90860,
       -3230
      ],
      "reach": 420,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -38400,
       -91180,
       -3198.7
      ],
      [
       -38144,
       -91180,
       -3134.6
      ],
      [
       -38144,
       -90796,
       -3177.1
      ],
      [
       -38272,
       -90476,
       -3190.9
      ]
     ],
     "bases": [
      "2d1de:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm",
      "2d1fd:Skyrim.esm"
     ],
     "tells": "women-safe",
     "until": "cleansed"
    },
    {
     "id": "forest-patrol-1",
     "name": "The forest: a patrol, west",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -41500,
       -87000,
       -3846
      ],
      "reach": 450,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -41820,
       -87192,
       -3835.2
      ],
      [
       -41564,
       -86936,
       -3846.8
      ],
      [
       -41372,
       -86616,
       -3859.7
      ]
     ],
     "bases": [
      "2d1de:Skyrim.esm",
      "2d1fc:Skyrim.esm",
      "5593b:Skyrim.esm"
     ],
     "until": "cleansed"
    },
    {
     "id": "forest-patrol-2",
     "name": "The forest: a patrol, east",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -25400,
       -83500,
       -2369
      ],
      "reach": 450,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -25464,
       -83884,
       -2455.5
      ],
      [
       -25656,
       -83500,
       -2414.2
      ],
      [
       -25144,
       -83436,
       -2317.4
      ]
     ],
     "bases": [
      "2d1e0:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "1fe8b:Skyrim.esm"
     ],
     "until": "cleansed"
    },
    {
     "id": "forest-patrol-3",
     "name": "The forest: a patrol, south",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -28900,
       -94000,
       -85
      ],
      "reach": 450,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -28708,
       -93808,
       -151.4
      ],
      [
       -29220,
       -93808,
       -57.4
      ],
      [
       -28708,
       -94192,
       -107.3
      ]
     ],
     "bases": [
      "2d1fc:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "1ff2a:Skyrim.esm"
     ],
     "until": "cleansed"
    },
    {
     "id": "forest-camp-1",
     "name": "The forest: necromancers at an empty camp",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -43050,
       -90420,
       -1924
      ],
      "reach": 420,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -42666,
       -90292,
       -1927.9
      ],
      [
       -42794,
       -90740,
       -1890.9
      ],
      [
       -43178,
       -90228,
       -1954.4
      ]
     ],
     "bases": [
      "551b0:Skyrim.esm",
      "551bb:Skyrim.esm",
      "2d1e0:Skyrim.esm"
     ],
     "until": "cleansed"
    },
    {
     "id": "forest-camp-2",
     "name": "The forest: cultists at an empty camp",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -34500,
       -94000,
       -329
      ],
      "reach": 420,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -34116,
       -94064,
       -334.3
      ],
      [
       -34564,
       -93872,
       -313.0
      ],
      [
       -34244,
       -93744,
       -294.5
      ]
     ],
     "bases": [
      "64a45:Skyrim.esm",
      "64a44:Skyrim.esm",
      "64a4a:Skyrim.esm"
     ],
     "names": [
      "Cultist of Peryite",
      "Cultist of Peryite",
      "Cultist of Peryite"
     ],
     "until": "cleansed"
    },
    {
     "id": "forest-camp-3",
     "name": "The forest: ghosts at an empty camp",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -24000,
       -89800,
       -523
      ],
      "reach": 420,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -24000,
       -89608,
       -526.7
      ],
      [
       -23872,
       -89480,
       -525.1
      ]
     ],
     "bases": [
      "b1f96:Skyrim.esm",
      "b1f9a:Skyrim.esm"
     ],
     "names": [
      "Ghost",
      "Ghost"
     ],
     "body": "spirit",
     "until": "cleansed"
    },
    {
     "id": "forest-wolves",
     "name": "The forest: sick wolves",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -38700,
       -97500,
       -193
      ],
      "reach": 450,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -38636,
       -97436,
       -194.3
      ],
      [
       -38956,
       -97628,
       -165.5
      ],
      [
       -39020,
       -97244,
       -206.6
      ]
     ],
     "bases": [
      "23abe:Skyrim.esm",
      "23abe:Skyrim.esm",
      "23abe:Skyrim.esm"
     ],
     "names": [
      "Infected Wolf",
      "Infected Wolf",
      "Infected Wolf"
     ],
     "until": "cleansed"
    },
    {
     "id": "forest-bear",
     "name": "The forest: a sick bear",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -31000,
       -94700,
       3
      ],
      "reach": 450,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -31256,
       -94764,
       17.0
      ]
     ],
     "bases": [
      "23a8a:Skyrim.esm"
     ],
     "names": [
      "Infected Bear"
     ],
     "until": "cleansed"
    },
    {
     "id": "forest-wraiths",
     "name": "The forest: ice wraiths on the slope",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -35900,
       -78600,
       -1620
      ],
      "reach": 450,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -36220,
       -78792,
       -1606.4
      ],
      [
       -36092,
       -78472,
       -1574.5
      ]
     ],
     "bases": [
      "23ab3:Skyrim.esm",
      "23ab3:Skyrim.esm"
     ],
     "until": "cleansed"
    },
    {
     "id": "perimeter-east",
     "name": "The edge of town, east",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -27700,
       -86750,
       -3040
      ],
      "reach": 600,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -27828,
       -87198,
       -3021.6
      ],
      [
       -27380,
       -86878,
       -2995.9
      ]
     ],
     "bases": [
      "2d1de:Skyrim.esm",
      "2d1fd:Skyrim.esm"
     ],
     "watch": true,
     "leash": 768,
     "until": "cleansed"
    },
    {
     "id": "perimeter-north",
     "name": "The edge of town, north",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -32400,
       -83600,
       -3150
      ],
      "reach": 700,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -32144,
       -84048,
       -3303.2
      ],
      [
       -32656,
       -83216,
       -3091.5
      ]
     ],
     "bases": [
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ],
     "watch": true,
     "leash": 768,
     "until": "cleansed"
    },
    {
     "id": "road-overlord",
     "name": "The road into town: an overlord",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -35000,
       -89850,
       -3020
      ],
      "reach": 480,
      "apart": 160,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -35000,
       -89850,
       -2979.1
      ]
     ],
     "bases": [
      "ddd59:Skyrim.esm"
     ],
     "names": [
      "Draugr Overlord"
     ],
     "watch": true,
     "leash": 768,
     "tells": "road-dead"
    },
    {
     "id": "streets-west",
     "name": "The streets, west",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -32700,
       -88500,
       -3111
      ],
      "reach": 700,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -32636,
       -88564,
       -3131.2
      ],
      [
       -33148,
       -88884,
       -3092.9
      ],
      [
       -32124,
       -88116,
       -3143.9
      ],
      [
       -33212,
       -88436,
       -3130.7
      ],
      [
       -32828,
       -88628,
       -3126.0
      ]
     ],
     "bases": [
      "1fe8b:Skyrim.esm",
      "38922:Skyrim.esm",
      "150ae:Dawnguard.esm",
      "71aa:Dawnguard.esm",
      "2d1fc:Skyrim.esm"
     ],
     "watch": true,
     "leash": 768,
     "tells": "west-clear",
     "until": "cleansed"
    },
    {
     "id": "streets-east",
     "name": "The streets, east",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -30300,
       -86700,
       -3111
      ],
      "reach": 700,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -29916,
       -86892,
       -3070.0
      ],
      [
       -30044,
       -86060,
       -3101.6
      ],
      [
       -30684,
       -86764,
       -3126.8
      ],
      [
       -30556,
       -86252,
       -3119.0
      ],
      [
       -30748,
       -86572,
       -3125.5
      ]
     ],
     "bases": [
      "1ff2a:Skyrim.esm",
      "387c7:Skyrim.esm",
      "150ae:Dawnguard.esm",
      "71aa:Dawnguard.esm",
      "2d1fd:Skyrim.esm"
     ],
     "watch": true,
     "leash": 768,
     "tells": "east-clear",
     "until": "cleansed"
    },
    {
     "id": "graveyard-overlord",
     "name": "The graveyard: an overlord",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -34569,
       -85447
      ],
      "reach": 650,
      "apart": 160,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -34569,
       -85383,
       -3472.9
      ]
     ],
     "bases": [
      "ddd5a:Skyrim.esm"
     ],
     "names": [
      "Draugr Overlord"
     ],
     "watch": true,
     "leash": 768,
     "tells": "grave-dead"
    },
    {
     "id": "graveyard-ghosts",
     "name": "The graveyard: ghosts",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -34569,
       -85447
      ],
      "reach": 650,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -35017,
       -85767,
       -3415.8
      ],
      [
       -34633,
       -85127,
       -3472.6
      ]
     ],
     "bases": [
      "b1f96:Skyrim.esm",
      "b1f97:Skyrim.esm"
     ],
     "names": [
      "Ghost",
      "Ghost"
     ],
     "body": "spirit",
     "watch": true,
     "leash": 768,
     "until": "cleansed"
    },
    {
     "id": "graveyard-wisps",
     "name": "The graveyard: wisps",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -35500,
       -85500
      ],
      "reach": 700,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -35628,
       -85180,
       -3460.3
      ],
      [
       -35756,
       -85564,
       -3445.6
      ],
      [
       -35820,
       -85052,
       -3479.5
      ]
     ],
     "bases": [
      "f1181:Skyrim.esm",
      "f1181:Skyrim.esm",
      "f1181:Skyrim.esm"
     ],
     "watch": true,
     "leash": 768,
     "until": "cleansed"
    },
    {
     "id": "longhouse-overlord",
     "name": "The Jarl's Longhouse: an overlord",
     "world": "13a79:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -632,
       114,
       0
      ],
      "reach": 700,
      "apart": 140,
      "first": true
     },
     "points": [
      [
       -696,
       114,
       0.0
      ]
     ],
     "bases": [
      "ddd5a:Skyrim.esm"
     ],
     "names": [
      "Draugr Overlord"
     ],
     "watch": true,
     "leash": 768,
     "tells": "longhouse-dead"
    },
    {
     "id": "inn-cultists",
     "name": "Dead Man's Drink: cultists and a warlock",
     "world": "3a184:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       1134,
       -260,
       0
      ],
      "reach": 600,
      "apart": 140
     },
     "points": [
      [
       686,
       -68,
       0.2
      ],
      [
       686,
       124,
       0.2
      ],
      [
       686,
       -260,
       0.0
      ]
     ],
     "bases": [
      "64a49:Skyrim.esm",
      "64a45:Skyrim.esm",
      "551b8:Skyrim.esm"
     ],
     "names": [
      "Cultist of Peryite",
      "Cultist of Peryite",
      ""
     ],
     "watch": true,
     "leash": 768,
     "tells": "inn-clear",
     "until": "cleansed"
    },
    {
     "id": "hall-tansing",
     "name": "The Hall of the Dead: Tansing",
     "world": "5fc000:Thornswood-Content.esp",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       160,
       -300,
       -216
      ],
      "reach": 700,
      "apart": 140,
      "first": true
     },
     "points": [
      [
       160,
       -236,
       -216.1
      ]
     ],
     "bases": [
      "e1040:Skyrim.esm"
     ],
     "names": [
      "Arch-necromancer Tansing"
     ],
     "hides": [
      1055,
      -486,
      -216
     ],
     "weaker": {
      "of": [
       "road-overlord",
       "graveyard-overlord",
       "longhouse-overlord"
      ],
      "each": 0.2
     },
     "tells": "tansing-dead"
    },
    {
     "id": "hall-shades",
     "name": "The Hall of the Dead: shades",
     "world": "5fc000:Thornswood-Content.esp",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -97,
       -230,
       -216
      ],
      "reach": 900,
      "apart": 140
     },
     "points": [
      [
       -737,
       -230,
       -216.1
      ],
      [
       -225,
       -294,
       -216.1
      ]
     ],
     "bases": [
      "9cb62:Skyrim.esm",
      "9cb63:Skyrim.esm"
     ],
     "names": [
      "Shade",
      "Shade"
     ],
     "body": "spirit",
     "until": "cleansed"
    },
    {
     "id": "hall-dead",
     "name": "The Hall of the Dead: the dead he raised",
     "world": "5fc000:Thornswood-Content.esp",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -97,
       -230,
       -216
      ],
      "reach": 900,
      "apart": 140
     },
     "points": [
      [
       415,
       -294,
       -216.1
      ],
      [
       -545,
       -230,
       -216.1
      ],
      [
       -33,
       -102,
       -216.1
      ],
      [
       -97,
       -422,
       -224.0
      ]
     ],
     "bases": [
      "5593b:Skyrim.esm",
      "38922:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ],
     "until": "cleansed"
    },
    {
     "id": "catacombs-ghosts",
     "name": "The Catacombs: ghosts",
     "world": "5f8000:Thornswood-Content.esp",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -91,
       -1919,
       -222
      ],
      "reach": 1000,
      "apart": 140
     },
     "points": [
      [
       -667,
       -2559,
       -222.5
      ],
      [
       485,
       -2687,
       -212.8
      ],
      [
       -91,
       -2495,
       -220.1
      ]
     ],
     "bases": [
      "b1f96:Skyrim.esm",
      "b1f97:Skyrim.esm",
      "b1f9a:Skyrim.esm"
     ],
     "names": [
      "Ghost",
      "Ghost",
      "Ghost"
     ],
     "body": "spirit",
     "until": "cleansed"
    },
    {
     "id": "catacombs-bonemen",
     "name": "The Catacombs: bonemen",
     "world": "5f8000:Thornswood-Content.esp",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -91,
       -1919,
       -222
      ],
      "reach": 1000,
      "apart": 140
     },
     "points": [
      [
       -91,
       -1279,
       -217.0
      ],
      [
       677,
       -1855,
       -220.0
      ]
     ],
     "bases": [
      "150ae:Dawnguard.esm",
      "71aa:Dawnguard.esm"
     ],
     "until": "cleansed"
    },
    {
     "id": "catacombs-avatar",
     "name": "The Catacombs: the Avatar of Peryite",
     "world": "5f8000:Thornswood-Content.esp",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -91,
       -4415,
       -475
      ],
      "reach": 1100,
      "apart": 140,
      "first": true
     },
     "points": [
      [
       -91,
       -4415,
       -475.5
      ]
     ],
     "bases": [
      "64a9f:Skyrim.esm"
     ],
     "names": [
      "Avatar of Peryite"
     ],
     "tells": "avatar-dead"
    },
    {
     "id": "temple-master",
     "name": "The temple: the Vampire Master",
     "world": "13a71:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -1500,
       -160,
       0
      ],
      "reach": 700,
      "apart": 100,
      "first": true
     },
     "points": [
      [
       -1628,
       -160,
       6.2
      ]
     ],
     "bases": [
      "75020d:Thornswood-Content.esp"
     ],
     "names": [
      "Vampire Master"
     ],
     "people": true,
     "until": "master-answered",
     "turns": [
      208
     ]
    },
    {
     "id": "temple-vampires",
     "name": "Outside the temple: vampires",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -34594,
       -84340
      ],
      "reach": 600,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -34402,
       -84724,
       -3478.3
      ],
      [
       -34146,
       -84532,
       -3474.3
      ],
      [
       -34082,
       -84276,
       -3457.5
      ],
      [
       -34594,
       -84916,
       -3477.3
      ],
      [
       -34210,
       -84788,
       -3486.8
      ]
     ],
     "bases": [
      "2e1fc:Skyrim.esm",
      "17701:Dawnguard.esm",
      "17700:Dawnguard.esm",
      "17f85:Dawnguard.esm",
      "2e1e1:Skyrim.esm"
     ],
     "watch": true,
     "leash": 768,
     "clean": true,
     "until": "vampires-out"
    },
    {
     "id": "alarm-west",
     "name": "Once somebody is seen: skeletons, west",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -33900,
       -89150,
       -3055
      ],
      "reach": 700,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -34284,
       -88958,
       -3020.3
      ],
      [
       -34348,
       -89534,
       -3022.3
      ],
      [
       -33388,
       -89086,
       -3082.6
      ],
      [
       -33580,
       -89086,
       -3073.4
      ]
     ],
     "bases": [
      "2d1de:Skyrim.esm",
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm",
      "2d1fd:Skyrim.esm"
     ],
     "when": "alarm",
     "watch": true,
     "leash": 768,
     "until": "cleansed"
    },
    {
     "id": "alarm-east",
     "name": "Once somebody is seen: bonemen and draugr, east",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -29400,
       -87000,
       -3000
      ],
      "reach": 700,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -29656,
       -87384,
       -3042.5
      ],
      [
       -30040,
       -86744,
       -3073.0
      ],
      [
       -29848,
       -87448,
       -3049.2
      ],
      [
       -29656,
       -86936,
       -3063.2
      ]
     ],
     "bases": [
      "150ae:Dawnguard.esm",
      "71aa:Dawnguard.esm",
      "1fe8b:Skyrim.esm",
      "1ff2a:Skyrim.esm"
     ],
     "when": "alarm",
     "watch": true,
     "leash": 768,
     "until": "cleansed"
    },
    {
     "id": "road-guards",
     "name": "The road into town: those with the overlord",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -35000,
       -89850,
       -3020
      ],
      "reach": 480,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -35320,
       -89914,
       -2960.4
      ],
      [
       -34744,
       -89850,
       -2990.9
      ],
      [
       -34936,
       -90042,
       -2970.5
      ],
      [
       -34808,
       -90234,
       -2963.1
      ]
     ],
     "bases": [
      "5593b:Skyrim.esm",
      "22400:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "2d1e0:Skyrim.esm"
     ],
     "until": "cleansed",
     "watch": true,
     "leash": 768
    },
    {
     "id": "graveyard-guards",
     "name": "The graveyard: those with the overlord",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -34569,
       -85447
      ],
      "reach": 650,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -34057,
       -85127,
       -3492.8
      ],
      [
       -34825,
       -85831,
       -3426.3
      ],
      [
       -33929,
       -85447,
       -3484.4
      ],
      [
       -34185,
       -85255,
       -3497.5
      ]
     ],
     "bases": [
      "1fe8b:Skyrim.esm",
      "22400:Skyrim.esm",
      "150ae:Dawnguard.esm",
      "71aa:Dawnguard.esm"
     ],
     "until": "cleansed",
     "watch": true,
     "leash": 768
    },
    {
     "id": "longhouse-guards",
     "name": "The Jarl's Longhouse: those with the overlord",
     "world": "13a79:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -632,
       114,
       0
      ],
      "reach": 700,
      "apart": 140
     },
     "points": [
      [
       -376,
       -206,
       0.0
      ],
      [
       -760,
       -14,
       0.0
      ],
      [
       -184,
       50,
       13.3
      ]
     ],
     "bases": [
      "5593b:Skyrim.esm",
      "1ff2a:Skyrim.esm",
      "38922:Skyrim.esm"
     ],
     "until": "cleansed",
     "watch": true,
     "leash": 768
    },
    {
     "id": "hall-necromancers",
     "name": "The Hall of the Dead: his necromancers",
     "world": "5fc000:Thornswood-Content.esp",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       160,
       -300,
       -216
      ],
      "reach": 700,
      "apart": 140
     },
     "points": [
      [
       224,
       -108,
       -216.1
      ],
      [
       -160,
       20,
       -216.1
      ]
     ],
     "bases": [
      "551bb:Skyrim.esm",
      "551b8:Skyrim.esm"
     ],
     "until": "cleansed"
    },
    {
     "id": "catacombs-cultists",
     "name": "The Catacombs: Peryite's cultists",
     "world": "5f8000:Thornswood-Content.esp",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -91,
       -4415,
       -475
      ],
      "reach": 1100,
      "apart": 140
     },
     "points": [
      [
       -155,
       -4159,
       -475.1
      ],
      [
       37,
       -3391,
       -472.2
      ],
      [
       485,
       -3519,
       -480.5
      ],
      [
       -219,
       -3519,
       -466.9
      ]
     ],
     "bases": [
      "64a49:Skyrim.esm",
      "64a45:Skyrim.esm",
      "64a44:Skyrim.esm",
      "64a4a:Skyrim.esm"
     ],
     "until": "cleansed",
     "names": [
      "Cultist of Peryite",
      "Cultist of Peryite",
      "Cultist of Peryite",
      "Cultist of Peryite"
     ]
    },
    {
     "id": "jail-guard",
     "name": "Falkreath's jail: a guard",
     "world": "ef324:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       1300,
       300,
       1
      ],
      "reach": 600,
      "apart": 120
     },
     "points": [
      [
       1620,
       -20,
       0.3
      ]
     ],
     "bases": [
      "1fe8b:Skyrim.esm"
     ],
     "tells": "jail-clear",
     "until": "cleansed",
     "watch": true,
     "leash": 768
    },
    {
     "id": "jail-more",
     "name": "Falkreath's jail: more guards, once somebody is seen",
     "world": "ef324:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       1300,
       300,
       1
      ],
      "reach": 600,
      "apart": 110
     },
     "points": [
      [
       1108,
       -212,
       1.7
      ],
      [
       1620,
       108,
       0.2
      ]
     ],
     "bases": [
      "551b0:Skyrim.esm",
      "387c7:Skyrim.esm"
     ],
     "tells": "jail-more-clear",
     "when": "alarm",
     "until": "cleansed"
    },
    {
     "id": "master-fights",
     "name": "The temple: the Vampire Master, answered",
     "world": "13a71:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -1500,
       -160,
       0
      ],
      "reach": 700,
      "apart": 64,
      "first": true
     },
     "points": [
      [
       -1628,
       -96,
       7.4
      ]
     ],
     "bases": [
      "2e519:Skyrim.esm"
     ],
     "names": [
      "Vampire Master"
     ],
     "when": "master-stands",
     "tells": "master-dead",
     "clean": true
    },
    {
     "id": "master-thrall",
     "name": "The temple: his thrall",
     "world": "13a71:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -1500,
       -160,
       0
      ],
      "reach": 700,
      "apart": 64
     },
     "points": [
      [
       -1884,
       -160,
       -0.0
      ]
     ],
     "bases": [
      "17f86:Dawnguard.esm"
     ],
     "when": "master-fights",
     "until": "cleansed",
     "clean": true
    },
    {
     "id": "woman",
     "name": "The forest: a woman who got out",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -38160,
       -91420,
       -3180
      ],
      "reach": 260,
      "apart": 110,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -38160,
       -91420,
       -3107.6
      ]
     ],
     "bases": [
      "c04b87:Thornswood-Content.esp"
     ],
     "names": [
      "Fleeing Woman"
     ],
     "people": true,
     "until": "cleansed",
     "turns": [
      321
     ]
    },
    {
     "id": "sick-woman",
     "name": "The forest: the other woman, who is sick",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -38160,
       -91420,
       -3180
      ],
      "reach": 300,
      "apart": 110,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -38288,
       -91420,
       -3138.0
      ]
     ],
     "bases": [
      "b63745:Thornswood-Content.esp"
     ],
     "names": [
      "Pale Woman"
     ],
     "people": true,
     "until": "cleansed",
     "turns": [
      330
     ]
    },
    {
     "id": "hunter",
     "name": "The forest: a hunter",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -39800,
       -88500,
       -3700
      ],
      "reach": 400,
      "apart": 110,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -39800,
       -88500,
       -3471.7
      ]
     ],
     "bases": [
      "b1ec11:Thornswood-Content.esp"
     ],
     "names": [
      "Wandering Hunter"
     ],
     "people": true,
     "until": "hunter-joined",
     "turns": [
      152
     ]
    },
    {
     "id": "soldier",
     "name": "The forest: a wounded soldier",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -36800,
       -92500,
       -1500
      ],
      "reach": 400,
      "apart": 110,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -36928,
       -92436,
       -2693.4
      ]
     ],
     "bases": [
      "d3839d:Thornswood-Content.esp"
     ],
     "names": [
      "Wounded Soldier"
     ],
     "people": true,
     "until": "soldier-healed",
     "turns": [
      314
     ]
    },
    {
     "id": "vigilant",
     "name": "The forest: an old Vigilant of Stendarr",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -34000,
       -92300,
       -1300
      ],
      "reach": 400,
      "apart": 110,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -34000,
       -92236,
       -2498.2
      ]
     ],
     "bases": [
      "bb2861:Thornswood-Content.esp"
     ],
     "names": [
      "Old Vigilant"
     ],
     "people": true,
     "until": "vigilant-joined",
     "turns": [
      296
     ]
    },
    {
     "id": "hunter-fights",
     "name": "Beside the party: the hunter",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -35900,
       -90700,
       -2900
      ],
      "reach": 300,
      "apart": 150,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -35900,
       -90700,
       -2887.9
      ]
     ],
     "bases": [
      "79dde8:Thornswood-Content.esp"
     ],
     "names": [
      "Wandering Hunter"
     ],
     "helps": true,
     "when": "hunter-joined",
     "until": "cleansed"
    },
    {
     "id": "soldier-fights",
     "name": "Beside the party: the soldier",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -35900,
       -90700,
       -2900
      ],
      "reach": 300,
      "apart": 150,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -36028,
       -90828,
       -2879.1
      ]
     ],
     "bases": [
      "a68724:Thornswood-Content.esp"
     ],
     "names": [
      "Kingdom Soldier"
     ],
     "helps": true,
     "when": "soldier-healed",
     "until": "cleansed"
    },
    {
     "id": "vigilant-fights",
     "name": "Beside the party: the Vigilant",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -35900,
       -90700,
       -2900
      ],
      "reach": 300,
      "apart": 150,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -36028,
       -90572,
       -2918.1
      ]
     ],
     "bases": [
      "d4c43c:Thornswood-Content.esp"
     ],
     "names": [
      "Old Vigilant"
     ],
     "helps": true,
     "when": "vigilant-joined",
     "until": "cleansed"
    },
    {
     "id": "armed-fights",
     "name": "Beside the party: the mill hand",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -29700,
       -87700,
       -3050
      ],
      "reach": 300,
      "apart": 150,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -29700,
       -87700,
       -3036.1
      ]
     ],
     "bases": [
      "6d72b4:Thornswood-Content.esp"
     ],
     "names": [
      "Falkreath Mill Hand"
     ],
     "helps": true,
     "when": "armed-joined",
     "until": "cleansed"
    },
    {
     "id": "farm",
     "name": "Falkreath: two people at the farm",
     "world": "13a72:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -600,
       -100,
       0
      ],
      "reach": 700,
      "apart": 110,
      "first": true
     },
     "points": [
      [
       -664,
       -36,
       0.6
      ],
      [
       -1112,
       -36,
       0.6
      ]
     ],
     "bases": [
      "a2cc52:Thornswood-Content.esp",
      "98f839:Thornswood-Content.esp"
     ],
     "names": [
      "Falkreath Farmer",
      "Falkreath Farmer"
     ],
     "people": true,
     "until": "farm-safe",
     "turns": [
      223,
      124
     ]
    },
    {
     "id": "inn",
     "name": "Dead Man's Drink: a serving maid",
     "world": "3a184:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -300,
       100,
       0
      ],
      "reach": 500,
      "apart": 110,
      "first": true
     },
     "points": [
      [
       -300,
       164,
       0.0
      ]
     ],
     "bases": [
      "c5edb8:Thornswood-Content.esp"
     ],
     "names": [
      "Falkreath Serving Maid"
     ],
     "people": true,
     "until": "inn-safe",
     "turns": [
      122
     ]
    },
    {
     "id": "goods",
     "name": "Gray Pine Goods: a sick trader",
     "world": "13a76:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -1300,
       -72,
       0
      ],
      "reach": 500,
      "apart": 110,
      "first": true
     },
     "points": [
      [
       -1300,
       -8,
       0.0
      ]
     ],
     "bases": [
      "b67f6b:Thornswood-Content.esp"
     ],
     "names": [
      "Sick Trader"
     ],
     "people": true,
     "until": "goods-sent",
     "turns": [
      211
     ]
    },
    {
     "id": "jail",
     "name": "Falkreath's jail: two sick prisoners",
     "world": "ef324:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       1500,
       380,
       1
      ],
      "reach": 600,
      "apart": 110,
      "first": true
     },
     "points": [
      [
       1436,
       444,
       0.6
      ],
      [
       1372,
       124,
       0.2
      ]
     ],
     "bases": [
      "8f4347:Thornswood-Content.esp",
      "7d1864:Thornswood-Content.esp"
     ],
     "names": [
      "Sick Prisoner",
      "Sick Prisoner"
     ],
     "people": true,
     "until": "jail-sent",
     "turns": [
      102,
      33
     ]
    },
    {
     "id": "woodcutter",
     "name": "Grave Concoctions: a wounded woodcutter",
     "world": "3a183:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -700,
       -100,
       0
      ],
      "reach": 500,
      "apart": 110,
      "first": true
     },
     "points": [
      [
       -700,
       -36,
       0.2
      ]
     ],
     "bases": [
      "bbc61c:Thornswood-Content.esp"
     ],
     "names": [
      "Wounded Woodcutter"
     ],
     "people": true,
     "until": "wounded-safe",
     "turns": [
      211
     ]
    },
    {
     "id": "armed",
     "name": "Lod's house: a mill hand with an axe",
     "world": "13a73:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       1350,
       -171,
       240
      ],
      "reach": 500,
      "apart": 110,
      "first": true
     },
     "points": [
      [
       1350,
       21,
       240.2
      ]
     ],
     "bases": [
      "6c51a4:Thornswood-Content.esp"
     ],
     "names": [
      "Falkreath Mill Hand"
     ],
     "people": true,
     "until": "armed-joined",
     "turns": [
      148
     ]
    },
    {
     "id": "clerk",
     "name": "Dengeir's hall: the Jarl's clerk",
     "world": "13a78:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       800,
       1900,
       0
      ],
      "reach": 500,
      "apart": 110,
      "first": true
     },
     "points": [
      [
       672,
       2348,
       0.0
      ]
     ],
     "bases": [
      "69b2f6:Thornswood-Content.esp"
     ],
     "names": [
      "Falkreath Clerk"
     ],
     "people": true,
     "until": "clerk-safe",
     "turns": [
      141
     ]
    },
    {
     "id": "temple-goods",
     "name": "The temple: the sick trader waits for the altar",
     "world": "13a71:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -1900,
       -200,
       0
      ],
      "reach": 500,
      "apart": 64,
      "first": true
     },
     "points": [
      [
       -1836,
       -200,
       15.5
      ]
     ],
     "bases": [
      "b67f6b:Thornswood-Content.esp"
     ],
     "names": [
      "Sick Trader"
     ],
     "people": true,
     "when": "goods-sent",
     "until": "goods-cured",
     "turns": [
      139
     ]
    },
    {
     "id": "temple-jail",
     "name": "The temple: the sick prisoners wait for the altar",
     "world": "13a71:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -1900,
       -200,
       0
      ],
      "reach": 500,
      "apart": 64,
      "first": true
     },
     "points": [
      [
       -1900,
       -72,
       -0.0
      ],
      [
       -1708,
       -136,
       23.2
      ]
     ],
     "bases": [
      "8f4347:Thornswood-Content.esp",
      "7d1864:Thornswood-Content.esp"
     ],
     "names": [
      "Sick Prisoner",
      "Sick Prisoner"
     ],
     "people": true,
     "when": "jail-sent",
     "until": "jail-cured",
     "turns": [
      145,
      184
     ]
    }
   ],
   "props": [
    {
     "key": "camp-tent-1",
     "base": "800e2:Skyrim.esm",
     "world": "3c:Skyrim.esm",
     "beside": "17766:Skyrim.esm",
     "pos": [
      -43050,
      -90420,
      -1921.9
     ],
     "turn": 200
    },
    {
     "key": "camp-fire-1",
     "base": "35f4b:Skyrim.esm",
     "world": "3c:Skyrim.esm",
     "beside": "17766:Skyrim.esm",
     "pos": [
      -42850,
      -90560,
      -1913.0
     ],
     "turn": 0
    },
    {
     "key": "camp-bed-1",
     "base": "94ac6:Skyrim.esm",
     "world": "3c:Skyrim.esm",
     "beside": "17766:Skyrim.esm",
     "pos": [
      -42700,
      -90650,
      -1894.7
     ],
     "turn": 60
    },
    {
     "key": "camp-tent-2",
     "base": "800dc:Skyrim.esm",
     "world": "3c:Skyrim.esm",
     "beside": "17766:Skyrim.esm",
     "pos": [
      -34500,
      -94000,
      -328.5
     ],
     "turn": 20
    },
    {
     "key": "camp-fire-2",
     "base": "35f4b:Skyrim.esm",
     "world": "3c:Skyrim.esm",
     "beside": "17766:Skyrim.esm",
     "pos": [
      -34330,
      -93850,
      -307.3
     ],
     "turn": 0
    },
    {
     "key": "camp-bed-2",
     "base": "94ac6:Skyrim.esm",
     "world": "3c:Skyrim.esm",
     "beside": "17766:Skyrim.esm",
     "pos": [
      -34250,
      -93980,
      -323.9
     ],
     "turn": 130
    },
    {
     "key": "camp-tent-3",
     "base": "800e2:Skyrim.esm",
     "world": "3c:Skyrim.esm",
     "beside": "17766:Skyrim.esm",
     "pos": [
      -24000,
      -89800,
      -523.2
     ],
     "turn": 290
    },
    {
     "key": "camp-fire-3",
     "base": "35f4b:Skyrim.esm",
     "world": "3c:Skyrim.esm",
     "beside": "17766:Skyrim.esm",
     "pos": [
      -23900,
      -89620,
      -524.3
     ],
     "turn": 0
    },
    {
     "key": "camp-bed-3",
     "base": "94ac6:Skyrim.esm",
     "world": "3c:Skyrim.esm",
     "beside": "17766:Skyrim.esm",
     "pos": [
      -24080,
      -89560,
      -528.9
     ],
     "turn": 210
    },
    {
     "key": "plague-street-w",
     "base": "bd6b8:Skyrim.esm",
     "world": "3c:Skyrim.esm",
     "beside": "17766:Skyrim.esm",
     "pos": [
      -32300,
      -88700,
      -3112.7
     ],
     "turn": 0,
     "reach": 200,
     "until": "cleansed"
    },
    {
     "key": "plague-street-e",
     "base": "bd6b8:Skyrim.esm",
     "world": "3c:Skyrim.esm",
     "beside": "17766:Skyrim.esm",
     "pos": [
      -30250,
      -86400,
      -3107.4
     ],
     "turn": 70,
     "reach": 200,
     "until": "cleansed"
    },
    {
     "key": "plague-graves",
     "base": "bd6b8:Skyrim.esm",
     "world": "3c:Skyrim.esm",
     "beside": "17766:Skyrim.esm",
     "pos": [
      -34900,
      -85450,
      -3446.1
     ],
     "turn": 140,
     "reach": 200,
     "until": "cleansed"
    },
    {
     "key": "plague-road",
     "base": "bd6b8:Skyrim.esm",
     "world": "3c:Skyrim.esm",
     "beside": "17766:Skyrim.esm",
     "pos": [
      -35200,
      -90050,
      -2957.8
     ],
     "turn": 210,
     "reach": 200,
     "until": "cleansed"
    },
    {
     "key": "plague-longhouse",
     "base": "bd6b8:Skyrim.esm",
     "world": "3c:Skyrim.esm",
     "beside": "17766:Skyrim.esm",
     "pos": [
      -29750,
      -87150,
      -3061.3
     ],
     "turn": 280,
     "reach": 200,
     "until": "cleansed"
    },
    {
     "key": "plague-hall",
     "base": "bd6b8:Skyrim.esm",
     "world": "5fc000:Thornswood-Content.esp",
     "beside": "5fc002:Thornswood-Content.esp",
     "pos": [
      -545,
      -500,
      -217
     ],
     "turn": 0,
     "reach": 200,
     "until": "cleansed"
    },
    {
     "key": "plague-cata-1",
     "base": "bd6b8:Skyrim.esm",
     "world": "5f8000:Thornswood-Content.esp",
     "beside": "5f819a:Thornswood-Content.esp",
     "pos": [
      200,
      -2450,
      -220
     ],
     "turn": 40,
     "reach": 200,
     "until": "cleansed"
    },
    {
     "key": "plague-cata-2",
     "base": "bd6b8:Skyrim.esm",
     "world": "5f8000:Thornswood-Content.esp",
     "beside": "5f819a:Thornswood-Content.esp",
     "pos": [
      -300,
      -4050,
      -472
     ],
     "turn": 100,
     "reach": 200,
     "until": "cleansed"
    },
    {
     "key": "peryite-shrine",
     "base": "959f86:Thornswood-Content.esp",
     "world": "5f8000:Thornswood-Content.esp",
     "beside": "5f8196:Thornswood-Content.esp",
     "pos": [
      -262,
      -4990,
      -472
     ],
     "turn": 90
    }
   ],
   "sums": [
    {
     "tell": "way-known",
     "of": [
      "forest-way",
      "crypt-way"
     ],
     "least": 1
    },
    {
     "tell": "helped",
     "of": [
      "hunter-joined",
      "soldier-healed",
      "vigilant-joined"
     ],
     "least": 1
    },
    {
     "tell": "inn-open",
     "of": [
      "inn-clear",
      "cleansed"
     ],
     "least": 1
    },
    {
     "tell": "west-open",
     "of": [
      "west-clear",
      "cleansed"
     ],
     "least": 1
    },
    {
     "tell": "east-open",
     "of": [
      "east-clear",
      "cleansed"
     ],
     "least": 1
    },
    {
     "tell": "jail-open",
     "of": [
      "jail-clear",
      "cleansed"
     ],
     "least": 1
    },
    {
     "tell": "jail-quiet",
     "of": [
      "jail-more-clear",
      "cleansed"
     ],
     "least": 1
    },
    {
     "tell": "overlords-down",
     "of": [
      "road-dead",
      "grave-dead",
      "longhouse-dead"
     ],
     "least": 3
    },
    {
     "tell": "bosses-down",
     "of": [
      "overlords-down",
      "tansing-dead",
      "avatar-dead"
     ],
     "least": 3
    },
    {
     "tell": "master-stands",
     "of": [
      "master-fights",
      "master-deal"
     ],
     "least": 1
    },
    {
     "tell": "master-answered",
     "of": [
      "master-fights",
      "master-deal",
      "master-recruited"
     ],
     "least": 1
    },
    {
     "tell": "master-settled",
     "of": [
      "master-dead",
      "master-recruited"
     ],
     "least": 1
    },
    {
     "tell": "vampires-out",
     "of": [
      "master-deal",
      "master-recruited",
      "cleansed"
     ],
     "least": 1
    },
    {
     "tell": "survivors-safe",
     "of": [
      "farm-safe",
      "inn-safe",
      "goods-cured",
      "jail-cured",
      "wounded-safe",
      "armed-joined",
      "clerk-safe"
     ],
     "least": 5
    }
   ],
   "loot": {
    "rooms": [
     "13a71:Skyrim.esm",
     "13a72:Skyrim.esm",
     "13a73:Skyrim.esm",
     "13a76:Skyrim.esm",
     "13a78:Skyrim.esm",
     "13a79:Skyrim.esm",
     "3a183:Skyrim.esm",
     "3a184:Skyrim.esm",
     "ef324:Skyrim.esm",
     "ef325:Skyrim.esm",
     "5fc000:Thornswood-Content.esp",
     "5f8000:Thornswood-Content.esp"
    ],
    "endChest": "9d1be:Skyrim.esm",
    "lock": 75,
    "when": "cleansed",
    "tells": "won",
    "shut": "The lock is rimed with something green, and it will not turn while Falkreath is sick.",
    "more": {
     "f4862:Skyrim.esm": {
      "when": "longhouse-dead",
      "shut": "The overlord in the Longhouse still watches the treasury."
     },
     "5fc0ca:Thornswood-Content.esp": {
      "when": "tansing-dead",
      "shut": "Cold runs up your arm, and the lid stays down. Tansing is not done with this."
     },
     "9d1cf:Skyrim.esm": {
      "when": "master-settled",
      "shut": "Whoever holds the temple has not finished with you."
     }
    },
    "chests": {
     "9d1be:Skyrim.esm": {
      "theme": "general",
      "end": [
       500,
       1000
      ],
      "gear": [
       [
        "Dawnguard Rune Axe"
       ],
       [
        "Dawnguard Rune Hammer"
       ],
       [
        "Dawnguard Heavy Armor of Peerless Health"
       ],
       [
        "Dawnguard Armor of Peerless Stamina"
       ]
      ],
      "unique": {
       "desc": "4e4ee:Skyrim.esm",
       "name": "Dawnbreaker",
       "say": "Dawnbreaker, the sword of Meridia"
      }
     },
     "f4862:Skyrim.esm": {
      "theme": "barrow",
      "end": [
       500,
       1000
      ],
      "gear": [
       [
        "Ebony Armor of Extreme Health",
        "Ebony Armor of Regeneration"
       ],
       [
        "Ebony War Axe of Winter",
        "Ebony Sword of Winter"
       ],
       [
        "nordic sword"
       ]
      ]
     },
     "5fc0ca:Thornswood-Content.esp": {
      "theme": "warlock",
      "end": [
       500,
       1000
      ],
      "gear": [
       [
        "Robes of Peerless Conjuration",
        "Hooded Necromancer Robes"
       ],
       [
        "Necromancer's Amulet"
       ],
       [
        "Staff of Dread Zombies",
        "Staff of Greater Reanimation"
       ],
       [
        "Daedric Mace of Devouring",
        "Ebony War Axe of the Vampire"
       ]
      ]
     },
     "9d1cf:Skyrim.esm": {
      "theme": "general",
      "end": [
       500,
       1000
      ],
      "gear": [
       [
        "Spell Tome: Bane of the Undead",
        "Spell Tome: Grand Healing",
        "Spell Tome: Guardian Circle",
        "Spell Tome: Turn Greater Undead"
       ],
       [
        "Amulet of Arkay"
       ],
       [
        "Holy Ebony Sword",
        "Holy Ebony War Axe"
       ]
      ]
     }
    },
    "piles": {
     "theme": "vampire",
     "urn": [
      10,
      50
     ],
     "chest": [
      50,
      100
     ],
     "things": {
      "chest": [
       5,
       7
      ]
     },
     "common": [
      "bone meal",
      "skull",
      "nordic sword",
      "black robes",
      "hooded black robes",
      "vampire robes",
      "Amulet of Arkay",
      "iron ingot",
      "steel ingot",
      "corundum ingot",
      "silver ingot",
      "ebony ore",
      "ale",
      "leather",
      "petty soul gem",
      "greater soul gem"
     ]
    }
   }
  },
  {
   "id": "falkreath-lich-king",
   "name": "The Lich-King of Falkreath",
   "about": "What the Cleansing of Falkreath leaves when somebody takes Peryite's offer: they are a Lich and hold the town with what is left of the dead. It is on until somebody beats them. Only the story of the cleansing starts it.",
   "leash": 1024,
   "tier": 5,
   "takes": true,
   "apart": true,
   "gold": [
    1,
    100
   ],
   "plague": true,
   "bodyMinutes": 5,
   "town": {
    "worlds": [
     "5f8000:Thornswood-Content.esp",
     "5fc000:Thornswood-Content.esp"
    ],
    "squares": {
     "3c:Skyrim.esm": [
      "-10,-23",
      "-6,-21",
      "-7,-21",
      "-7,-22",
      "-8,-21",
      "-8,-22",
      "-8,-23",
      "-9,-21",
      "-9,-22",
      "-9,-23"
     ]
    }
   },
   "locks": {
    "buildings": [
     "13a71:Skyrim.esm",
     "13a72:Skyrim.esm",
     "13a73:Skyrim.esm",
     "13a76:Skyrim.esm",
     "13a78:Skyrim.esm",
     "13a79:Skyrim.esm",
     "3a183:Skyrim.esm",
     "3a184:Skyrim.esm",
     "ef324:Skyrim.esm",
     "ef325:Skyrim.esm"
    ],
    "holds": [
     "falkreath"
    ]
   },
   "quest": {
    "least": 3,
    "ticked": true,
    "factions": [
     "Vigilants of Stendarr",
     "Dawnguard"
    ]
   },
   "lich": {
    "tells": "lich-beaten",
    "skin": 10467488,
    "words": [
     "Peryite keeps his word. Your heart stops, and you do not fall.",
     "You are a Lich, and Falkreath is yours. The dead here leave you and your party be, and the plague does not touch you.",
     "What heals the living burns you, and so does everything holy. You can cast what the dead can.",
     "It lasts until somebody kills you. Then you live again, as you were, and Falkreath is free."
    ],
    "spells": [
     "Blizzard",
     "Dead Thrall",
     "Dread Zombie",
     "Frost Thrall",
     "Icy Spear",
     "Invisibility",
     "Raise Zombie",
     "Wall of Frost"
    ],
    "adds": {
     "health": 300,
     "magicka": 400
    }
   },
   "groups": [
    {
     "id": "forest-patrol-1",
     "name": "The forest: a patrol, west",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -41500,
       -87000,
       -3846
      ],
      "reach": 450,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -41820,
       -87192,
       -3835.2
      ],
      [
       -41564,
       -86936,
       -3846.8
      ],
      [
       -41372,
       -86616,
       -3859.7
      ]
     ],
     "bases": [
      "2d1de:Skyrim.esm",
      "2d1fc:Skyrim.esm",
      "5593b:Skyrim.esm"
     ]
    },
    {
     "id": "forest-patrol-2",
     "name": "The forest: a patrol, east",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -25400,
       -83500,
       -2369
      ],
      "reach": 450,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -25464,
       -83884,
       -2455.5
      ],
      [
       -25656,
       -83500,
       -2414.2
      ],
      [
       -25144,
       -83436,
       -2317.4
      ]
     ],
     "bases": [
      "2d1e0:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "1fe8b:Skyrim.esm"
     ]
    },
    {
     "id": "forest-patrol-3",
     "name": "The forest: a patrol, south",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -28900,
       -94000,
       -85
      ],
      "reach": 450,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -28708,
       -93808,
       -151.4
      ],
      [
       -29220,
       -93808,
       -57.4
      ],
      [
       -28708,
       -94192,
       -107.3
      ]
     ],
     "bases": [
      "2d1fc:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "1ff2a:Skyrim.esm"
     ]
    },
    {
     "id": "perimeter-east",
     "name": "The edge of town, east",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -27700,
       -86750,
       -3040
      ],
      "reach": 600,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -27828,
       -87198,
       -3021.6
      ],
      [
       -27380,
       -86878,
       -2995.9
      ]
     ],
     "bases": [
      "2d1de:Skyrim.esm",
      "2d1fd:Skyrim.esm"
     ]
    },
    {
     "id": "perimeter-north",
     "name": "The edge of town, north",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -32400,
       -83600,
       -3150
      ],
      "reach": 700,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -32144,
       -84048,
       -3303.2
      ],
      [
       -32656,
       -83216,
       -3091.5
      ]
     ],
     "bases": [
      "2d1e0:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "road-guards",
     "name": "The road into town: those with the overlord",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -35000,
       -89850,
       -3020
      ],
      "reach": 480,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -35320,
       -89914,
       -2960.4
      ],
      [
       -35064,
       -89914,
       -2972.3
      ],
      [
       -34936,
       -90042,
       -2970.5
      ],
      [
       -34808,
       -90234,
       -2963.1
      ]
     ],
     "bases": [
      "5593b:Skyrim.esm",
      "22400:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "2d1e0:Skyrim.esm"
     ]
    },
    {
     "id": "streets-west",
     "name": "The streets, west",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -32700,
       -88500,
       -3111
      ],
      "reach": 700,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -32636,
       -88564,
       -3131.2
      ],
      [
       -33148,
       -88884,
       -3092.9
      ],
      [
       -32124,
       -88116,
       -3143.9
      ],
      [
       -33212,
       -88436,
       -3130.7
      ],
      [
       -32828,
       -88628,
       -3126.0
      ]
     ],
     "bases": [
      "1fe8b:Skyrim.esm",
      "38922:Skyrim.esm",
      "150ae:Dawnguard.esm",
      "71aa:Dawnguard.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "streets-east",
     "name": "The streets, east",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -30300,
       -86700,
       -3111
      ],
      "reach": 700,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -29916,
       -86892,
       -3070.0
      ],
      [
       -30044,
       -86060,
       -3101.6
      ],
      [
       -30684,
       -86764,
       -3126.8
      ],
      [
       -30556,
       -86252,
       -3119.0
      ],
      [
       -30748,
       -86572,
       -3125.5
      ]
     ],
     "bases": [
      "1ff2a:Skyrim.esm",
      "387c7:Skyrim.esm",
      "150ae:Dawnguard.esm",
      "71aa:Dawnguard.esm",
      "2d1fd:Skyrim.esm"
     ]
    },
    {
     "id": "graveyard-guards",
     "name": "The graveyard: those with the overlord",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -34569,
       -85447
      ],
      "reach": 650,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -34057,
       -85127,
       -3492.8
      ],
      [
       -34825,
       -85831,
       -3426.3
      ],
      [
       -34505,
       -85383,
       -3479.6
      ],
      [
       -34185,
       -85255,
       -3497.5
      ]
     ],
     "bases": [
      "1fe8b:Skyrim.esm",
      "22400:Skyrim.esm",
      "150ae:Dawnguard.esm",
      "71aa:Dawnguard.esm"
     ]
    },
    {
     "id": "graveyard-ghosts",
     "name": "The graveyard: ghosts",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -34569,
       -85447
      ],
      "reach": 650,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -35017,
       -85767,
       -3415.8
      ],
      [
       -34633,
       -85127,
       -3472.6
      ]
     ],
     "bases": [
      "b1f96:Skyrim.esm",
      "b1f97:Skyrim.esm"
     ],
     "names": [
      "Ghost",
      "Ghost"
     ],
     "body": "spirit"
    },
    {
     "id": "graveyard-wisps",
     "name": "The graveyard: wisps",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -35500,
       -85500
      ],
      "reach": 700,
      "apart": 160,
      "outside": true
     },
     "points": [
      [
       -35628,
       -85180,
       -3460.3
      ],
      [
       -35756,
       -85564,
       -3445.6
      ],
      [
       -35820,
       -85052,
       -3479.5
      ]
     ],
     "bases": [
      "f1181:Skyrim.esm",
      "f1181:Skyrim.esm",
      "f1181:Skyrim.esm"
     ]
    },
    {
     "id": "longhouse-guards",
     "name": "The Jarl's Longhouse: those with the overlord",
     "world": "13a79:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -632,
       114,
       0
      ],
      "reach": 700,
      "apart": 140
     },
     "points": [
      [
       -376,
       -206,
       0.0
      ],
      [
       -760,
       -14,
       0.0
      ],
      [
       -184,
       50,
       13.3
      ]
     ],
     "bases": [
      "5593b:Skyrim.esm",
      "1ff2a:Skyrim.esm",
      "38922:Skyrim.esm"
     ]
    },
    {
     "id": "hall-dead",
     "name": "The Hall of the Dead: the dead he raised",
     "world": "5fc000:Thornswood-Content.esp",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -97,
       -230,
       -216
      ],
      "reach": 900,
      "apart": 140
     },
     "points": [
      [
       415,
       -294,
       -216.1
      ],
      [
       -737,
       -230,
       -216.1
      ],
      [
       -33,
       -102,
       -216.1
      ],
      [
       -97,
       -422,
       -224.0
      ]
     ],
     "bases": [
      "5593b:Skyrim.esm",
      "38922:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "2d1fc:Skyrim.esm"
     ]
    },
    {
     "id": "hall-shades",
     "name": "The Hall of the Dead: shades",
     "world": "5fc000:Thornswood-Content.esp",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -97,
       -230,
       -216
      ],
      "reach": 900,
      "apart": 140
     },
     "points": [
      [
       223,
       -166,
       -216.1
      ],
      [
       -225,
       -294,
       -216.1
      ]
     ],
     "bases": [
      "9cb62:Skyrim.esm",
      "9cb63:Skyrim.esm"
     ],
     "names": [
      "Shade",
      "Shade"
     ],
     "body": "spirit"
    },
    {
     "id": "witness",
     "name": "The forest: the woman who got out, again",
     "world": "3c:Skyrim.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       -38160,
       -91420,
       -3180
      ],
      "reach": 260,
      "apart": 110,
      "outside": true,
      "first": true
     },
     "points": [
      [
       -38160,
       -91420,
       -3107.6
      ]
     ],
     "bases": [
      "c04b87:Thornswood-Content.esp"
     ],
     "names": [
      "Fleeing Woman"
     ],
     "people": true,
     "turns": [
      321
     ]
    }
   ]
  },
  {
   "id": "volkihar-guest",
   "name": "The Vampire Master at Castle Volkihar",
   "about": "The Vampire Master of Falkreath stands in Castle Volkihar's hall once one of the clan has talked him into it. Only the story of the cleansing starts it.",
   "leash": 768,
   "tier": 0,
   "apart": true,
   "bodyMinutes": 5,
   "locks": {
    "buildings": [],
    "holds": []
   },
   "groups": [
    {
     "id": "master-guest",
     "name": "Castle Volkihar: the Vampire Master",
     "world": "803:Dawnguard.esm",
     "from": "scripts/dev/Place-EventGroups.py, round place",
     "place": {
      "at": [
       3308,
       -3668,
       6656
      ],
      "reach": 500,
      "apart": 110,
      "first": true
     },
     "points": [
      [
       3308,
       -3668,
       6656.0
      ]
     ],
     "bases": [
      "75020d:Thornswood-Content.esp"
     ],
     "names": [
      "Vampire Master"
     ],
     "people": true,
     "turns": [
      180
     ]
    }
   ]
  },
  {
   "id": "held-winterhold",
   "name": "Winterhold held by necromancers",
   "about": "Necromancers and warlocks hold Winterhold and its College. Their own people are dead.",
   "leash": 768,
   "tier": 2,
   "takes": true,
   "bodyMinutes": 5,
   "town": {
    "worlds": [],
    "squares": {
     "3c:Skyrim.esm": [
      "26,23",
      "26,24",
      "26,25",
      "26,26",
      "27,23",
      "27,24",
      "27,25",
      "27,26",
      "27,27",
      "28,23",
      "28,26",
      "28,27",
      "29,27"
     ]
    }
   },
   "groups": [
    {
     "id": "streets-1",
     "name": "The streets, 1",
     "world": "3c:Skyrim.esm",
     "from": "where the city guards of the game stood (their placed actors, cut by the catalogue)",
     "points": [
      [
       110290.4,
       100463.1,
       -9032.0
      ],
      [
       110471.0,
       100546.1,
       -9032.0
      ],
      [
       110079.1,
       100343.0,
       -9032.0
      ]
     ],
     "bases": [
      "551b0:Skyrim.esm",
      "551b8:Skyrim.esm",
      "551bb:Skyrim.esm"
     ]
    },
    {
     "id": "winterholdjarlslonghouse",
     "name": "The Jarl's Longhouse",
     "world": "13818:Skyrim.esm",
     "from": "where the game's own people of the Jarl's Longhouse stood",
     "points": [
      [
       573.8,
       1047.6,
       263.0
      ],
      [
       -30.3,
       914.0,
       -0.0
      ],
      [
       -213.8,
       521.1,
       0.0
      ]
     ],
     "bases": [
      "551b8:Skyrim.esm",
      "551bb:Skyrim.esm",
      "551b9:Skyrim.esm"
     ]
    },
    {
     "id": "winterholdthefrozenhearth",
     "name": "The Frozen Hearth",
     "world": "13814:Skyrim.esm",
     "from": "where the game's own people of the Frozen Hearth stood",
     "points": [
      [
       1944.8,
       696.5,
       0.0
      ],
      [
       1986.1,
       -209.8,
       0.0
      ],
      [
       1470.5,
       17.3,
       0.0
      ],
      [
       1912.5,
       -37.1,
       2.8
      ]
     ],
     "bases": [
      "551b8:Skyrim.esm",
      "551bb:Skyrim.esm",
      "551b9:Skyrim.esm",
      "44cdf:Skyrim.esm"
     ]
    },
    {
     "id": "winterholdcollegehallofcountenan",
     "name": "The College's Hall of Countenance",
     "world": "1380f:Skyrim.esm",
     "from": "where the game's own people of the College's Hall of Countenance stood",
     "points": [
      [
       530.3,
       30.1,
       6.8
      ],
      [
       -600.2,
       109.6,
       28.6
      ],
      [
       -376.5,
       394.6,
       -384.0
      ],
      [
       403.2,
       -356.7,
       -384.0
      ]
     ],
     "bases": [
      "551b8:Skyrim.esm",
      "551bb:Skyrim.esm",
      "551b9:Skyrim.esm",
      "44cdf:Skyrim.esm"
     ]
    },
    {
     "id": "winterholdcollegehallofattainmen",
     "name": "The College's Hall of Attainment",
     "world": "cab91:Skyrim.esm",
     "from": "where the game's own people of the College's Hall of Attainment stood",
     "points": [
      [
       413.9,
       349.0,
       0.0
      ],
      [
       -334.6,
       426.5,
       -0.0
      ],
      [
       361.4,
       -506.4,
       0.0
      ],
      [
       -529.6,
       12.8,
       -384.0
      ]
     ],
     "bases": [
      "551b8:Skyrim.esm",
      "551bb:Skyrim.esm",
      "551b9:Skyrim.esm",
      "44cdf:Skyrim.esm"
     ]
    }
   ],
   "locks": {
    "buildings": [
     "1380e:Skyrim.esm",
     "1380f:Skyrim.esm",
     "13810:Skyrim.esm",
     "13812:Skyrim.esm",
     "13813:Skyrim.esm",
     "13814:Skyrim.esm",
     "13818:Skyrim.esm",
     "2bcd7:Skyrim.esm",
     "37a7d:Skyrim.esm",
     "5d01d:Skyrim.esm",
     "961ff:Skyrim.esm",
     "ae783:Skyrim.esm",
     "cab91:Skyrim.esm",
     "cab92:Skyrim.esm"
    ],
    "holds": [
     "winterhold"
    ]
   }
  },
  {
   "id": "held-whiterun",
   "name": "Whiterun held by its corrupt court",
   "about": "Something corrupts the court of Whiterun. The undead walk its streets and necromancers keep Dragonsreach. Its own people are dead.",
   "leash": 768,
   "tier": 2,
   "takes": true,
   "bodyMinutes": 5,
   "town": {
    "worlds": [
     "1a26f:Skyrim.esm",
     "46033:Skyrim.esm"
    ],
    "squares": {
     "3c:Skyrim.esm": [
      "3,-1",
      "3,-2",
      "3,-3",
      "3,-4",
      "4,-1",
      "4,-2",
      "4,-3",
      "4,-4",
      "5,-1",
      "5,-2",
      "5,-3",
      "5,-4",
      "5,-5",
      "6,-1",
      "6,-2",
      "6,-3",
      "6,-5",
      "6,-6",
      "6,0",
      "7,-1",
      "7,-5",
      "7,0",
      "8,-5"
     ]
    }
   },
   "groups": [
    {
     "id": "streets-1",
     "name": "The streets, 1",
     "world": "1a26f:Skyrim.esm",
     "from": "where the city guards of the game stood (their placed actors, cut by the catalogue)",
     "points": [
      [
       27182.5,
       1654.8,
       -1324.6
      ],
      [
       26964.7,
       1648.7,
       -1427.0
      ],
      [
       26996.9,
       1847.4,
       -1319.8
      ],
      [
       26832.6,
       1515.9,
       -1461.9
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm"
     ]
    },
    {
     "id": "streets-2",
     "name": "The streets, 2",
     "world": "1a26f:Skyrim.esm",
     "from": "where the city guards of the game stood (their placed actors, cut by the catalogue)",
     "points": [
      [
       28599.5,
       -600.5,
       -1360.5
      ],
      [
       28408.7,
       -578.6,
       -1360.5
      ],
      [
       28407.0,
       -395.7,
       -1360.5
      ],
      [
       28248.4,
       -400.3,
       -1360.5
      ]
     ],
     "bases": [
      "2d1fd:Skyrim.esm",
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "5593f:Skyrim.esm"
     ]
    },
    {
     "id": "streets-3",
     "name": "The streets, 3",
     "world": "1a26f:Skyrim.esm",
     "from": "where the city guards of the game stood (their placed actors, cut by the catalogue)",
     "points": [
      [
       26079.1,
       1905.5,
       -1434.6
      ],
      [
       26234.4,
       1909.1,
       -1434.6
      ],
      [
       26230.2,
       1747.6,
       -1434.6
      ],
      [
       26441.9,
       2134.4,
       -1371.6
      ]
     ],
     "bases": [
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "5593f:Skyrim.esm",
      "2d1e0:Skyrim.esm"
     ]
    },
    {
     "id": "whiterundragonsreach",
     "name": "Dragonsreach",
     "world": "165a3:Skyrim.esm",
     "from": "where the game's own people of Dragonsreach stood",
     "points": [
      [
       -289.8,
       2852.1,
       10.1
      ],
      [
       -901.9,
       -68.9,
       -317.2
      ],
      [
       1083.3,
       2025.5,
       -80.0
      ],
      [
       -304.0,
       1616.0,
       -80.0
      ]
     ],
     "bases": [
      "551b9:Skyrim.esm",
      "551bb:Skyrim.esm",
      "551b8:Skyrim.esm",
      "551b0:Skyrim.esm"
     ]
    },
    {
     "id": "whiterunbanneredmare",
     "name": "The Bannered Mare",
     "world": "1605e:Skyrim.esm",
     "from": "where the game's own people of the Bannered Mare stood",
     "points": [
      [
       -122.0,
       -55.4,
       64.0
      ],
      [
       -136.2,
       -699.6,
       69.2
      ],
      [
       44.1,
       27.8,
       68.0
      ],
      [
       66.3,
       -580.0,
       67.6
      ]
     ],
     "bases": [
      "2d1fd:Skyrim.esm",
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "5593f:Skyrim.esm"
     ]
    },
    {
     "id": "whiteruntempleofkynareth",
     "name": "The Temple of Kynareth",
     "world": "165a7:Skyrim.esm",
     "from": "where the game's own people of the Temple of Kynareth stood",
     "points": [
      [
       353.9,
       -62.5,
       64.0
      ],
      [
       562.0,
       49.0,
       63.0
      ],
      [
       514.5,
       292.7,
       64.0
      ],
      [
       231.1,
       76.6,
       54.0
      ]
     ],
     "bases": [
      "2d1fd:Skyrim.esm",
      "38906:Skyrim.esm",
      "2d1de:Skyrim.esm",
      "5593f:Skyrim.esm"
     ]
    }
   ],
   "locks": {
    "buildings": [
     "10c00f:Skyrim.esm",
     "10c010:Skyrim.esm",
     "127a24:JK's Whiterun's Outskirts.esp",
     "14b2bd:JK's Whiterun's Outskirts.esp",
     "14b2e9:JK's Whiterun's Outskirts.esp",
     "14d44:JK's Whiterun's Outskirts.esp",
     "14d5a:JK's Whiterun's Outskirts.esp",
     "15207:Skyrim.esm",
     "15a667:JK's Whiterun's Outskirts.esp",
     "1605e:Skyrim.esm",
     "165a0:Skyrim.esm",
     "165a3:Skyrim.esm",
     "165a6:Skyrim.esm",
     "165a7:Skyrim.esm",
     "165a8:Skyrim.esm",
     "165aa:Skyrim.esm",
     "165ab:Skyrim.esm",
     "165ac:Skyrim.esm",
     "165ad:Skyrim.esm",
     "165ae:Skyrim.esm",
     "165af:Skyrim.esm",
     "165b1:Skyrim.esm",
     "165b2:Skyrim.esm",
     "165b3:Skyrim.esm",
     "165b5:Skyrim.esm",
     "165b6:Skyrim.esm",
     "165b7:Skyrim.esm",
     "17dfef:JK's Whiterun's Outskirts.esp",
     "183132:JK's Whiterun's Outskirts.esp",
     "188383:JK's Whiterun's Outskirts.esp",
     "1883a0:JK's Whiterun's Outskirts.esp",
     "1884aa:JK's Whiterun's Outskirts.esp",
     "1db4e:Skyrim.esm",
     "334ab:JK's Whiterun's Outskirts.esp",
     "334ac:JK's Whiterun's Outskirts.esp",
     "334b1:JK's Whiterun's Outskirts.esp",
     "334b2:JK's Whiterun's Outskirts.esp",
     "351ec:Skyrim.esm",
     "36ed5:Skyrim.esm",
     "36ed6:Skyrim.esm",
     "38632:JK's Whiterun's Outskirts.esp",
     "38633:JK's Whiterun's Outskirts.esp",
     "3863a:JK's Whiterun's Outskirts.esp",
     "3865e:JK's Whiterun's Outskirts.esp",
     "38665:JK's Whiterun's Outskirts.esp",
     "3d35a:Skyrim.esm",
     "479d5:JK's Whiterun's Outskirts.esp",
     "47aac:JK's Whiterun's Outskirts.esp",
     "4a376:Skyrim.esm",
     "51d8c:JK's Whiterun's Outskirts.esp",
     "56ed3:JK's Whiterun's Outskirts.esp",
     "56ef9:JK's Whiterun's Outskirts.esp",
     "580a2:Skyrim.esm",
     "7207d:Skyrim.esm",
     "72080:Skyrim.esm",
     "7947a:Skyrim.esm",
     "80c6a:Skyrim.esm",
     "918d3:Skyrim.esm",
     "94bab:Skyrim.esm",
     "aa96:JK's Whiterun's Outskirts.esp",
     "aa9c:JK's Whiterun's Outskirts.esp",
     "aa9f:JK's Whiterun's Outskirts.esp",
     "aaa0:JK's Whiterun's Outskirts.esp",
     "b9bb3:Skyrim.esm",
     "b9bb4:Skyrim.esm",
     "c5aa0:Skyrim.esm",
     "fc27:JK's Whiterun's Outskirts.esp",
     "fc8ad:Skyrim.esm",
     "fc8d8:Skyrim.esm",
     "fee74:JK's Whiterun's Outskirts.esp",
     "gate:whiterun-main"
    ],
    "holds": [
     "whiterun"
    ]
   }
  },
  {
   "id": "held-morthal",
   "name": "Morthal held by the undead",
   "about": "Kroseth's undead wiped out Morthal and still hold it. Its own people are dead.",
   "leash": 768,
   "tier": 2,
   "takes": true,
   "bodyMinutes": 5,
   "town": {
    "worlds": [],
    "squares": {
     "3c:Skyrim.esm": [
      "-10,15",
      "-10,16",
      "-10,17",
      "-10,18",
      "-11,15",
      "-11,16",
      "-8,15",
      "-9,15",
      "-9,16"
     ]
    }
   },
   "groups": [
    {
     "id": "streets-1",
     "name": "The streets, 1",
     "world": "3c:Skyrim.esm",
     "from": "where the city guards of the game stood (their placed actors, cut by the catalogue)",
     "points": [
      [
       -37899.6,
       62696.1,
       -13883.1
      ],
      [
       -37726.1,
       62598.3,
       -13866.5
      ],
      [
       -37977.1,
       62931.7,
       -13895.9
      ],
      [
       -37653.2,
       62747.6,
       -13871.1
      ]
     ],
     "bases": [
      "5593e:Skyrim.esm",
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm",
      "38922:Skyrim.esm"
     ]
    },
    {
     "id": "streets-2",
     "name": "The streets, 2",
     "world": "3c:Skyrim.esm",
     "from": "where the city guards of the game stood (their placed actors, cut by the catalogue)",
     "points": [
      [
       -38149.1,
       63112.5,
       -13921.2
      ],
      [
       -38205.3,
       62965.8,
       -13913.7
      ],
      [
       -38125.8,
       62829.9,
       -13899.1
      ],
      [
       -37793.3,
       62927.7,
       -13892.1
      ]
     ],
     "bases": [
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm",
      "38922:Skyrim.esm",
      "2d1de:Skyrim.esm"
     ]
    },
    {
     "id": "morthalhighmoonhall",
     "name": "Highmoon Hall",
     "world": "138cc:Skyrim.esm",
     "from": "where the game's own people of Highmoon Hall stood",
     "points": [
      [
       -88.7,
       1296.9,
       1.3
      ],
      [
       609.3,
       1089.7,
       263.0
      ],
      [
       -868.2,
       1155.3,
       262.0
      ],
      [
       516.2,
       1280.2,
       18.6
      ]
     ],
     "bases": [
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm",
      "38922:Skyrim.esm",
      "2d1de:Skyrim.esm"
     ]
    },
    {
     "id": "morthalmoorsideinn",
     "name": "The Moorside Inn",
     "world": "138ce:Skyrim.esm",
     "from": "where the game's own people of the Moorside Inn stood",
     "points": [
      [
       794.5,
       -143.3,
       11.0
      ],
      [
       1176.2,
       -36.7,
       0.0
      ]
     ],
     "bases": [
      "2d1fd:Skyrim.esm",
      "b1f96:Skyrim.esm"
     ]
    }
   ],
   "locks": {
    "buildings": [
     "10ceea:Skyrim.esm",
     "138ca:Skyrim.esm",
     "138cb:Skyrim.esm",
     "138cc:Skyrim.esm",
     "138cd:Skyrim.esm",
     "138ce:Skyrim.esm",
     "138cf:Skyrim.esm",
     "138d0:Skyrim.esm",
     "138e1:Skyrim.esm",
     "5d010:Skyrim.esm"
    ],
    "holds": [
     "morthal"
    ]
   }
  }
 ]
}
};

/*
  THE TABLES READ OUT OF THE LOAD ORDER ARE FILES BESIDE THE GAMEMODE (#5191).

  Every table a builder reads out of the plugins (scripts/mods/
  content-tables.json) is its own file, game/gamemode-tables/<NAME>.json in
  the repository and gamemode-tables\<NAME>.json in the server's folder, and
  `const <NAME> = table('<NAME>')` reads it when the gamemode loads. Until #5191
  each builder pasted its table into this file, so every change to the
  content changed the same lines here and no two content pull requests could
  merge side by side. The server runs this file from a temp folder
  (requireTemp), so the folder is found from the server's working folder,
  where server-settings.json is read from too: gamemode-tables there, else
  game/gamemode-tables, for a harness run from the repository's root.

  The whole folder is read once, the first time a table is asked for, and
  every table() of this load answers from that one read, including the ones a
  catalogue makes later while the server runs. So a load runs one set of
  tables, and a deploy that puts a new folder in changes nothing until it
  reloads the gamemode. The load logs the folder as the git tree id of its
  files, the id `git rev-parse <commit>:game/gamemode-tables` prints, beside
  the git blob of gamemode.js, and the deploy agent and Reload.ps1 wait for
  both before they call a reload done. A folder that is not there, a table
  that is not in it or one that does not parse stops the load and names the
  file: a gamemode with an empty table would run and answer wrong.
*/
var GAMEMODE_TABLES = null;
function tableFolder() {
  if (GAMEMODE_TABLES) { return GAMEMODE_TABLES; }
  const fs = require('fs');
  const path = require('path');
  const here = require('process').cwd();
  const tried = [path.join(here, 'gamemode-tables'), path.join(here, 'game', 'gamemode-tables')];
  const dir = tried.find(function (d) { try { return fs.statSync(d).isDirectory(); } catch (e) { return false; } });
  if (!dir) { throw new Error('the gamemode tables are in neither ' + tried.join(' nor ') + ' (#5191)'); }
  const texts = {};
  const entries = [];
  for (const f of fs.readdirSync(dir).filter(function (n) { return /^[A-Z][A-Z0-9_]*\.json$/.test(n); }).sort()) {
    const bytes = fs.readFileSync(path.join(dir, f));
    texts[f.slice(0, -5)] = bytes.toString('utf8');
    entries.push(Buffer.concat([Buffer.from('100644 ' + f + '\0', 'utf8'), Buffer.from(gamemodeId(bytes).blob, 'hex')]));
  }
  const body = Buffer.concat(entries);
  const tree = require('crypto').createHash('sha1').update('tree ' + body.length + '\0').update(body).digest('hex');
  GAMEMODE_TABLES = { dir: dir, texts: texts, tree: tree, count: entries.length };
  return GAMEMODE_TABLES;
}
function table(name) {
  const t = tableFolder();
  const f = require('path').join(t.dir, name + '.json');
  if (!Object.prototype.hasOwnProperty.call(t.texts, name)) { throw new Error('gamemode table ' + f + ' is not there (#5191)'); }
  try { return JSON.parse(t.texts[name]); } catch (e) { throw new Error('gamemode table ' + f + ' does not parse: ' + e.message + ' (#5191)'); }
}

const DATA = table('DATA');
// What the game calls each place and which hold it is in, by the square of
// ground outdoors and by the room (#10246, scripts/dev/Build-PlaceTable.py);
// see groundOf in respawn-resolution.ts.
const PLACES = table('PLACES');
const STATIONS = {"saltQuarry":"dde4ef:Thornswood-Content.esp","charcoalKiln":"1547e:Thornswood-Content.esp","beehive":"dbf8b3:Thornswood-Content.esp"};
const ITEMS = {"saltPile":"34cdf:Skyrim.esm","fireSalts":"3ad5e:Skyrim.esm","frostSalts":"3ad5f:Skyrim.esm","voidSalts":"3ad60:Skyrim.esm","firewood":"6f993:Skyrim.esm","charcoal":"33760:Skyrim.esm","charcoalT1":"15481:Thornswood-Content.esp","charcoalT2":"15482:Thornswood-Content.esp","charcoalT3":"15484:Thornswood-Content.esp","charcoalT4":"15485:Thornswood-Content.esp","butter":"353c:HearthFires.esm","milk":"3534:HearthFires.esm","chickenEgg":"23d77:Skyrim.esm","honeycomb":"b08c5:Skyrim.esm"};
const WATERS = table('WATERS');
// Where every lit fire of the load order stands, by the cell or worldspace
// the server names (#4722, #4940); see the fire in the needs block.
const FIRE_SPOTS = table('FIRE_SPOTS');
// Where every tent of the load order stands, turned and scaled, with the box
// its model fills (#6479); see tentHere in the needs block.
const TENT_SPOTS = table('TENT_SPOTS');
// The snow on the ground, the water planes and the placed waters of the load
// order (#8318); see the place in the needs block.
const GROUND = table('GROUND');
const WELLS = table('WELLS');
const WEATHER = table('WEATHER');
const WARMTH = table('WARMTH');
const FOODS = table('FOODS');
const FOOD_GROUPS = {"items":{"10211a:Skyrim.esm":"raw","10394d:Skyrim.esm":"ingredient","10d666:Skyrim.esm":"ingredient","117ff:HearthFires.esm":"cooked","11801:HearthFires.esm":"cooked","1391d:Dawnguard.esm":"drugs","14dc4:Dawnguard.esm":"ingredient","18001:Thornswood-Content.esp":"tea","18002:Thornswood-Content.esp":"tea","18003:Thornswood-Content.esp":"tea","19010:Thornswood-Content.esp":"soup","19011:Thornswood-Content.esp":"cooked","19012:Thornswood-Content.esp":"cooked","19013:Thornswood-Content.esp":"cooked","19014:Thornswood-Content.esp":"cooked","19015:Thornswood-Content.esp":"soup","19016:Thornswood-Content.esp":"soup","19017:Thornswood-Content.esp":"soup","19018:Thornswood-Content.esp":"soup","19019:Thornswood-Content.esp":"cooked","1901a:Thornswood-Content.esp":"soup","1901b:Thornswood-Content.esp":"soup","1901c:Thornswood-Content.esp":"cooked","1901d:Thornswood-Content.esp":"cooked","1901e:Thornswood-Content.esp":"soup","1901f:Thornswood-Content.esp":"soup","19020:Thornswood-Content.esp":"soup","19021:Thornswood-Content.esp":"soup","19022:Thornswood-Content.esp":"soup","19023:Thornswood-Content.esp":"cooked","19024:Thornswood-Content.esp":"cooked","19025:Thornswood-Content.esp":"cooked","19026:Thornswood-Content.esp":"cooked","19027:Thornswood-Content.esp":"cooked","19028:Thornswood-Content.esp":"cooked","19029:Thornswood-Content.esp":"cooked","1902a:Thornswood-Content.esp":"cooked","1902b:Thornswood-Content.esp":"cooked","1902c:Thornswood-Content.esp":"cooked","1902d:Thornswood-Content.esp":"cooked","1902e:Thornswood-Content.esp":"soup","1902f:Thornswood-Content.esp":"soup","19030:Thornswood-Content.esp":"cooked","19031:Thornswood-Content.esp":"cooked","19032:Thornswood-Content.esp":"cooked","19033:Thornswood-Content.esp":"cooked","19034:Thornswood-Content.esp":"cooked","19035:Thornswood-Content.esp":"cooked","19036:Thornswood-Content.esp":"cooked","19037:Thornswood-Content.esp":"cooked","19038:Thornswood-Content.esp":"cooked","19039:Thornswood-Content.esp":"cooked","1903a:Thornswood-Content.esp":"cooked","1903b:Thornswood-Content.esp":"cooked","1903c:Thornswood-Content.esp":"cooked","1903d:Thornswood-Content.esp":"cooked","1903e:Thornswood-Content.esp":"cooked","1903f:Thornswood-Content.esp":"cooked","19040:Thornswood-Content.esp":"cooked","19041:Thornswood-Content.esp":"cooked","19042:Thornswood-Content.esp":"cooked","19043:Thornswood-Content.esp":"cooked","19044:Thornswood-Content.esp":"cooked","19045:Thornswood-Content.esp":"cooked","19046:Thornswood-Content.esp":"soup","19047:Thornswood-Content.esp":"soup","19048:Thornswood-Content.esp":"soup","19049:Thornswood-Content.esp":"soup","1904a:Thornswood-Content.esp":"soup","1904b:Thornswood-Content.esp":"soup","1904c:Thornswood-Content.esp":"soup","1904d:Thornswood-Content.esp":"soup","1904e:Thornswood-Content.esp":"cooked","1a010:Thornswood-Content.esp":"feast","1a011:Thornswood-Content.esp":"feast","1a012:Thornswood-Content.esp":"feast","1a013:Thornswood-Content.esp":"feast","1a030:Thornswood-Content.esp":"feast","1a031:Thornswood-Content.esp":"feast","1a032:Thornswood-Content.esp":"feast","1a033:Thornswood-Content.esp":"feast","1a040:Thornswood-Content.esp":"ale","1a041:Thornswood-Content.esp":"ale","1a042:Thornswood-Content.esp":"ale","1a043:Thornswood-Content.esp":"ale","1c000:Thornswood-Content.esp":"soup","1c001:Thornswood-Content.esp":"soup","1c003:Thornswood-Content.esp":"soup","1c004:Thornswood-Content.esp":"soup","1c006:Thornswood-Content.esp":"soup","1c007:Thornswood-Content.esp":"soup","1c009:Thornswood-Content.esp":"soup","1c00a:Thornswood-Content.esp":"soup","1c00c:Thornswood-Content.esp":"cooked","1c00d:Thornswood-Content.esp":"cooked","1c00f:Thornswood-Content.esp":"cooked","1c010:Thornswood-Content.esp":"cooked","1c012:Thornswood-Content.esp":"soup","1c013:Thornswood-Content.esp":"soup","1c015:Thornswood-Content.esp":"soup","1c016:Thornswood-Content.esp":"soup","1c018:Thornswood-Content.esp":"cooked","1c019:Thornswood-Content.esp":"cooked","1c01b:Thornswood-Content.esp":"cooked","1c01c:Thornswood-Content.esp":"cooked","1c01e:Thornswood-Content.esp":"cooked","1c01f:Thornswood-Content.esp":"cooked","1c021:Thornswood-Content.esp":"cooked","1c022:Thornswood-Content.esp":"cooked","1c024:Thornswood-Content.esp":"cooked","1c025:Thornswood-Content.esp":"cooked","1c027:Thornswood-Content.esp":"cooked","1c028:Thornswood-Content.esp":"cooked","1c02a:Thornswood-Content.esp":"cooked","1c02b:Thornswood-Content.esp":"cooked","1c02d:Thornswood-Content.esp":"cooked","1c02e:Thornswood-Content.esp":"cooked","1c030:Thornswood-Content.esp":"cooked","1c031:Thornswood-Content.esp":"cooked","1c033:Thornswood-Content.esp":"cooked","1c034:Thornswood-Content.esp":"cooked","1c036:Thornswood-Content.esp":"cooked","1c037:Thornswood-Content.esp":"cooked","1c039:Thornswood-Content.esp":"cooked","1c03a:Thornswood-Content.esp":"cooked","1c03c:Thornswood-Content.esp":"cooked","1c03d:Thornswood-Content.esp":"cooked","1c03f:Thornswood-Content.esp":"cooked","1c040:Thornswood-Content.esp":"cooked","1c042:Thornswood-Content.esp":"cooked","1c043:Thornswood-Content.esp":"cooked","1c045:Thornswood-Content.esp":"cooked","1c046:Thornswood-Content.esp":"cooked","1c048:Thornswood-Content.esp":"cooked","1c049:Thornswood-Content.esp":"cooked","1c04b:Thornswood-Content.esp":"cooked","1c04c:Thornswood-Content.esp":"cooked","1c04e:Thornswood-Content.esp":"cooked","1c04f:Thornswood-Content.esp":"cooked","1c051:Thornswood-Content.esp":"cooked","1c052:Thornswood-Content.esp":"cooked","1c054:Thornswood-Content.esp":"cooked","1c055:Thornswood-Content.esp":"cooked","1c057:Thornswood-Content.esp":"cooked","1c058:Thornswood-Content.esp":"cooked","1c05a:Thornswood-Content.esp":"cooked","1c05b:Thornswood-Content.esp":"cooked","1c05d:Thornswood-Content.esp":"cooked","1c05e:Thornswood-Content.esp":"cooked","1c060:Thornswood-Content.esp":"cooked","1c061:Thornswood-Content.esp":"cooked","1c063:Thornswood-Content.esp":"cooked","1c064:Thornswood-Content.esp":"cooked","1c066:Thornswood-Content.esp":"soup","1c067:Thornswood-Content.esp":"soup","1c069:Thornswood-Content.esp":"soup","1c06a:Thornswood-Content.esp":"soup","1c06c:Thornswood-Content.esp":"soup","1c06d:Thornswood-Content.esp":"soup","1c06f:Thornswood-Content.esp":"soup","1c070:Thornswood-Content.esp":"soup","1c072:Thornswood-Content.esp":"soup","1c073:Thornswood-Content.esp":"soup","1c075:Thornswood-Content.esp":"soup","1c076:Thornswood-Content.esp":"soup","1c078:Thornswood-Content.esp":"soup","1c079:Thornswood-Content.esp":"soup","1c07b:Thornswood-Content.esp":"soup","1c07c:Thornswood-Content.esp":"soup","1c07e:Thornswood-Content.esp":"cooked","1c07f:Thornswood-Content.esp":"cooked","1c081:Thornswood-Content.esp":"cooked","1c082:Thornswood-Content.esp":"cooked","1c084:Thornswood-Content.esp":"soup","1c085:Thornswood-Content.esp":"soup","1c087:Thornswood-Content.esp":"soup","1c088:Thornswood-Content.esp":"soup","1c08a:Thornswood-Content.esp":"soup","1c08b:Thornswood-Content.esp":"soup","1c08d:Thornswood-Content.esp":"soup","1c08e:Thornswood-Content.esp":"soup","1c090:Thornswood-Content.esp":"cooked","1c091:Thornswood-Content.esp":"cooked","1c093:Thornswood-Content.esp":"cooked","1c094:Thornswood-Content.esp":"cooked","1c096:Thornswood-Content.esp":"soup","1c097:Thornswood-Content.esp":"soup","1c099:Thornswood-Content.esp":"soup","1c09a:Thornswood-Content.esp":"soup","1c09c:Thornswood-Content.esp":"soup","1c09d:Thornswood-Content.esp":"soup","1c09f:Thornswood-Content.esp":"soup","1c0a0:Thornswood-Content.esp":"soup","1c0a2:Thornswood-Content.esp":"soup","1c0a3:Thornswood-Content.esp":"soup","1c0a5:Thornswood-Content.esp":"soup","1c0a6:Thornswood-Content.esp":"soup","1c0a8:Thornswood-Content.esp":"soup","1c0a9:Thornswood-Content.esp":"soup","1c0ab:Thornswood-Content.esp":"soup","1c0ac:Thornswood-Content.esp":"soup","1c0ae:Thornswood-Content.esp":"soup","1c0af:Thornswood-Content.esp":"soup","1c0b1:Thornswood-Content.esp":"soup","1c0b2:Thornswood-Content.esp":"soup","1c0b4:Thornswood-Content.esp":"cooked","1c0b5:Thornswood-Content.esp":"cooked","1c0b7:Thornswood-Content.esp":"cooked","1c0b8:Thornswood-Content.esp":"cooked","1c0ba:Thornswood-Content.esp":"cooked","1c0bb:Thornswood-Content.esp":"cooked","1c0bd:Thornswood-Content.esp":"cooked","1c0be:Thornswood-Content.esp":"cooked","1c0c0:Thornswood-Content.esp":"cooked","1c0c1:Thornswood-Content.esp":"cooked","1c0c3:Thornswood-Content.esp":"cooked","1c0c4:Thornswood-Content.esp":"cooked","1c0c6:Thornswood-Content.esp":"cooked","1c0c7:Thornswood-Content.esp":"cooked","1c0c9:Thornswood-Content.esp":"cooked","1c0ca:Thornswood-Content.esp":"cooked","1c0cc:Thornswood-Content.esp":"cooked","1c0cd:Thornswood-Content.esp":"cooked","1c0cf:Thornswood-Content.esp":"cooked","1c0d0:Thornswood-Content.esp":"cooked","1c0d2:Thornswood-Content.esp":"soup","1c0d3:Thornswood-Content.esp":"soup","1c0d5:Thornswood-Content.esp":"soup","1c0d6:Thornswood-Content.esp":"soup","1c0d8:Thornswood-Content.esp":"soup","1c0d9:Thornswood-Content.esp":"soup","1c0db:Thornswood-Content.esp":"soup","1c0dc:Thornswood-Content.esp":"soup","1c0de:Thornswood-Content.esp":"soup","1c0df:Thornswood-Content.esp":"soup","1c0e1:Thornswood-Content.esp":"soup","1c0e2:Thornswood-Content.esp":"soup","1c0e4:Thornswood-Content.esp":"soup","1c0e5:Thornswood-Content.esp":"soup","1c0e7:Thornswood-Content.esp":"soup","1c0e8:Thornswood-Content.esp":"soup","1c0ea:Thornswood-Content.esp":"soup","1c0eb:Thornswood-Content.esp":"soup","1c0ed:Thornswood-Content.esp":"soup","1c0ee:Thornswood-Content.esp":"soup","1c0f0:Thornswood-Content.esp":"soup","1c0f1:Thornswood-Content.esp":"soup","1c0f3:Thornswood-Content.esp":"soup","1c0f4:Thornswood-Content.esp":"soup","1c0f6:Thornswood-Content.esp":"soup","1c0f7:Thornswood-Content.esp":"soup","1c0f9:Thornswood-Content.esp":"soup","1c0fa:Thornswood-Content.esp":"soup","1c0fc:Thornswood-Content.esp":"soup","1c0fd:Thornswood-Content.esp":"soup","1c0ff:Thornswood-Content.esp":"soup","1c100:Thornswood-Content.esp":"soup","1c102:Thornswood-Content.esp":"cooked","1c103:Thornswood-Content.esp":"cooked","1c105:Thornswood-Content.esp":"cooked","1c106:Thornswood-Content.esp":"cooked","206e7:Dragonborn.esm":"ingredient","3533:HearthFires.esm":"cooked","3534:HearthFires.esm":"drink","3537:HearthFires.esm":"cooked","3538:HearthFires.esm":"ingredient","3539:HearthFires.esm":"cooked","353a:HearthFires.esm":"cooked","353b:HearthFires.esm":"cooked","353c:HearthFires.esm":"ingredient","353d:HearthFires.esm":"soup","353e:HearthFires.esm":"soup","353f:HearthFires.esm":"cooked","3540:HearthFires.esm":"raw","3541:HearthFires.esm":"cooked","3bd14:Dragonborn.esm":"raw","3bd15:Dragonborn.esm":"raw","3cd5b:Dragonborn.esm":"soup","3cf72:Dragonborn.esm":"cooked","3d125:Dragonborn.esm":"raw","3f4bd:Skyrim.esm":"drugs","57a7a:Skyrim.esm":"drugs","60017a:Thornswood-Content.esp":"cooked","6004b2:Thornswood-Content.esp":"cooked","60c755:Thornswood-Content.esp":"cooked","61e27e:Thornswood-Content.esp":"cooked","627a4c:Thornswood-Content.esp":"cooked","635889:Thornswood-Content.esp":"cooked","643c84:Thornswood-Content.esp":"cooked","64b2e:Skyrim.esm":"ingredient","64b2f:Skyrim.esm":"ingredient","64b30:Skyrim.esm":"cooked","64b31:Skyrim.esm":"prepared","64b32:Skyrim.esm":"prepared","64b33:Skyrim.esm":"prepared","64b34:Skyrim.esm":"prepared","64b35:Skyrim.esm":"prepared","64b36:Skyrim.esm":"prepared","64b38:Skyrim.esm":"cooked","64b39:Skyrim.esm":"prepared","64b3a:Skyrim.esm":"cooked","64b3b:Skyrim.esm":"cooked","64b3c:Skyrim.esm":"cooked","64b3d:Skyrim.esm":"cooked","64b3e:Skyrim.esm":"cooked","64b3f:Skyrim.esm":"ingredient","64b40:Skyrim.esm":"ingredient","64b41:Skyrim.esm":"ingredient","64b42:Skyrim.esm":"ingredient","64b43:Skyrim.esm":"cooked","64cd2d:Thornswood-Content.esp":"cooked","6502ca:Thornswood-Content.esp":"cooked","65c37:Skyrim.esm":"ale","65c38:Skyrim.esm":"ale","65c39:Skyrim.esm":"ale","65c97:Skyrim.esm":"cooked","65c98:Skyrim.esm":"prepared","65c99:Skyrim.esm":"raw","65c9a:Skyrim.esm":"raw","65c9b:Skyrim.esm":"raw","65c9c:Skyrim.esm":"raw","65c9d:Skyrim.esm":"raw","65c9e:Skyrim.esm":"raw","65c9f:Skyrim.esm":"raw","668f46:Thornswood-Content.esp":"cooked","669a2:Skyrim.esm":"raw","669a3:Skyrim.esm":"prepared","669a4:Skyrim.esm":"raw","669a5:Skyrim.esm":"ingredient","66ae4c:Thornswood-Content.esp":"cooked","67fc43:Thornswood-Content.esp":"cooked","682b4f:Thornswood-Content.esp":"cooked","6b50c9:Thornswood-Content.esp":"cooked","6bad0a:Thornswood-Content.esp":"cooked","6ce37d:Thornswood-Content.esp":"cooked","6e6a61:Thornswood-Content.esp":"cooked","70704b:Thornswood-Content.esp":"cooked","721e8:Skyrim.esm":"cooked","7224c:Skyrim.esm":"cooked","7224e:Skyrim.esm":"cooked","722b0:Skyrim.esm":"cooked","722bb:Skyrim.esm":"cooked","722bd:Skyrim.esm":"cooked","722c2:Skyrim.esm":"cooked","722c7:Skyrim.esm":"cooked","7310bd:Thornswood-Content.esp":"cooked","732e68:Thornswood-Content.esp":"cooked","76fb12:Thornswood-Content.esp":"cooked","7be8fd:Thornswood-Content.esp":"cooked","7c95cd:Thornswood-Content.esp":"cooked","7e13c5:Thornswood-Content.esp":"cooked","7e9272:Thornswood-Content.esp":"cooked","7ec2bc:Thornswood-Content.esp":"cooked","80d:Gourmet.esp":"cooked","810:Gourmet.esp":"cooked","814d4e:Thornswood-Content.esp":"cooked","815:Gourmet.esp":"cooked","816:Gourmet.esp":"soup","817:Gourmet.esp":"soup","818:Gourmet.esp":"soup","81c:Gourmet.esp":"soup","822:Gourmet.esp":"ale","827341:Thornswood-Content.esp":"cooked","851332:Thornswood-Content.esp":"cooked","87a:ccBGSSSE001-Fish.esm":"cooked","87b:ccBGSSSE001-Fish.esm":"cooked","87c:ccBGSSSE001-Fish.esm":"cooked","87e:ccBGSSSE001-Fish.esm":"cooked","87f:ccBGSSSE001-Fish.esm":"cooked","880:ccBGSSSE001-Fish.esm":"cooked","881:ccBGSSSE001-Fish.esm":"cooked","883:ccBGSSSE001-Fish.esm":"cooked","886:ccBGSSSE001-Fish.esm":"cooked","887:ccBGSSSE001-Fish.esm":"cooked","88985a:Thornswood-Content.esp":"cooked","88d:ccBGSSSE001-Fish.esm":"cooked","88f:ccBGSSSE001-Fish.esm":"cooked","890:ccBGSSSE001-Fish.esm":"raw","896:ccBGSSSE001-Fish.esm":"raw","897:ccBGSSSE001-Fish.esm":"raw","898:ccBGSSSE001-Fish.esm":"raw","89a:ccBGSSSE001-Fish.esm":"cooked","89b:ccBGSSSE001-Fish.esm":"raw","89c:ccBGSSSE001-Fish.esm":"raw","89e:ccBGSSSE001-Fish.esm":"raw","8a173d:Thornswood-Content.esp":"cooked","8a2:ccBGSSSE001-Fish.esm":"raw","8a4:ccBGSSSE001-Fish.esm":"raw","8a5:ccBGSSSE001-Fish.esm":"cooked","8aa:Gourmet.esp":"cooked","8ac:Gourmet.esp":"raw","8ae:Gourmet.esp":"raw","8b1:Gourmet.esp":"soup","8b3:Gourmet.esp":"soup","8b5fec:Thornswood-Content.esp":"cooked","8bb6cc:Thornswood-Content.esp":"cooked","8d5d84:Thornswood-Content.esp":"cooked","8e2:Gourmet.esp":"cooked","8e4:Gourmet.esp":"cooked","8e4f5e:Thornswood-Content.esp":"cooked","8e9a03:Thornswood-Content.esp":"cooked","8ea:Gourmet.esp":"soup","8eb:Gourmet.esp":"soup","8f5:Gourmet.esp":"soup","8f66f9:Thornswood-Content.esp":"cooked","8f6:Gourmet.esp":"soup","8f7:Gourmet.esp":"soup","901:Gourmet.esp":"cooked","902:Gourmet.esp":"cooked","903:Gourmet.esp":"cooked","917f39:Thornswood-Content.esp":"cooked","925f8a:Thornswood-Content.esp":"cooked","936:Gourmet.esp":"drugs","93e786:Thornswood-Content.esp":"cooked","943b79:Thornswood-Content.esp":"cooked","962f47:Thornswood-Content.esp":"cooked","9644dd:Thornswood-Content.esp":"cooked","968f7d:Thornswood-Content.esp":"cooked","981:Gourmet.esp":"cooked","9db:HearthFires.esm":"cooked","9dc:HearthFires.esm":"cooked","9df:Gourmet.esp":"soup","9e0:Gourmet.esp":"soup","9e1:Gourmet.esp":"soup","9e2:Gourmet.esp":"soup","9e3:Gourmet.esp":"soup","9e4:Gourmet.esp":"soup","9e5:Gourmet.esp":"soup","9e6:Gourmet.esp":"soup","9fc1ae:Thornswood-Content.esp":"cooked","a210ff:Thornswood-Content.esp":"cooked","a53956:Thornswood-Content.esp":"cooked","a9ccd9:Thornswood-Content.esp":"cooked","ac18ea:Thornswood-Content.esp":"cooked","aed90:Skyrim.esm":"drugs","af4f27:Thornswood-Content.esp":"cooked","b07e8f:Thornswood-Content.esp":"cooked","b3b816:Thornswood-Content.esp":"cooked","b5247c:Thornswood-Content.esp":"cooked","b71910:Thornswood-Content.esp":"cooked","bc701a:Thornswood-Content.esp":"cooked","bd8d5c:Thornswood-Content.esp":"cooked","be42e5:Thornswood-Content.esp":"cooked","bed346:Thornswood-Content.esp":"cooked","bfdcfc:Thornswood-Content.esp":"cooked","c0861c:Thornswood-Content.esp":"cooked","c21ded:Thornswood-Content.esp":"cooked","c2637a:Thornswood-Content.esp":"cooked","c2a0b3:Thornswood-Content.esp":"cooked","c5f6bc:Thornswood-Content.esp":"cooked","c7004d:Thornswood-Content.esp":"cooked","c8b4b0:Thornswood-Content.esp":"cooked","c92fda:Thornswood-Content.esp":"cooked","c975fb:Thornswood-Content.esp":"cooked","cadfb:Skyrim.esm":"prepared","cd614:Skyrim.esm":"cooked","cf3400:Thornswood-Content.esp":"cooked","d28245:Thornswood-Content.esp":"cooked","d6eeb1:Thornswood-Content.esp":"cooked","d8da51:Thornswood-Content.esp":"cooked","d98073:Thornswood-Content.esp":"cooked","da07b8:Thornswood-Content.esp":"cooked","da62b5:Thornswood-Content.esp":"cooked","dc172:Skyrim.esm":"drugs","e8448:Skyrim.esm":"cooked","e8947:Skyrim.esm":"cooked","eba01:Skyrim.esm":"soup","eba02:Skyrim.esm":"soup","eba03:Skyrim.esm":"raw","edb2e:Skyrim.esm":"raw","f2011:Skyrim.esm":"raw","f4314:Skyrim.esm":"soup","f4315:Skyrim.esm":"soup","f431b:Skyrim.esm":"soup","f431c:Skyrim.esm":"soup","f431d:Skyrim.esm":"soup","f431e:Skyrim.esm":"soup","f4320:Skyrim.esm":"cooked"},"strip":{"groups":["raw","cooked","soup","ingredient","prepared","drink"],"keep":{}},"season":{"plain":{"soup":"warm"},"extras":{"34d22:Skyrim.esm":"guard","34cdf:Skyrim.esm":"stamina"},"dishes":{"1c000:Thornswood-Content.esp":{"of":"353d:HearthFires.esm","extra":"34d22:Skyrim.esm","recipe":"1c002:Thornswood-Content.esp"},"1c001:Thornswood-Content.esp":{"of":"353d:HearthFires.esm","extra":"34d22:Skyrim.esm"},"1c003:Thornswood-Content.esp":{"of":"353d:HearthFires.esm","extra":"34cdf:Skyrim.esm","recipe":"1c005:Thornswood-Content.esp"},"1c004:Thornswood-Content.esp":{"of":"353d:HearthFires.esm","extra":"34cdf:Skyrim.esm"},"1c006:Thornswood-Content.esp":{"of":"353e:HearthFires.esm","extra":"34d22:Skyrim.esm","recipe":"1c008:Thornswood-Content.esp"},"1c007:Thornswood-Content.esp":{"of":"353e:HearthFires.esm","extra":"34d22:Skyrim.esm"},"1c009:Thornswood-Content.esp":{"of":"353e:HearthFires.esm","extra":"34cdf:Skyrim.esm","recipe":"1c00b:Thornswood-Content.esp"},"1c00a:Thornswood-Content.esp":{"of":"353e:HearthFires.esm","extra":"34cdf:Skyrim.esm"},"1c00c:Thornswood-Content.esp":{"of":"353f:HearthFires.esm","extra":"34d22:Skyrim.esm","recipe":"1c00e:Thornswood-Content.esp"},"1c00d:Thornswood-Content.esp":{"of":"353f:HearthFires.esm","extra":"34d22:Skyrim.esm"},"1c00f:Thornswood-Content.esp":{"of":"353f:HearthFires.esm","extra":"34cdf:Skyrim.esm","recipe":"1c011:Thornswood-Content.esp"},"1c010:Thornswood-Content.esp":{"of":"353f:HearthFires.esm","extra":"34cdf:Skyrim.esm"},"1c012:Thornswood-Content.esp":{"of":"3cd5b:Dragonborn.esm","extra":"34d22:Skyrim.esm","recipe":"1c014:Thornswood-Content.esp"},"1c013:Thornswood-Content.esp":{"of":"3cd5b:Dragonborn.esm","extra":"34d22:Skyrim.esm"},"1c015:Thornswood-Content.esp":{"of":"3cd5b:Dragonborn.esm","extra":"34cdf:Skyrim.esm","recipe":"1c017:Thornswood-Content.esp"},"1c016:Thornswood-Content.esp":{"of":"3cd5b:Dragonborn.esm","extra":"34cdf:Skyrim.esm"},"1c018:Thornswood-Content.esp":{"of":"3cf72:Dragonborn.esm","extra":"34d22:Skyrim.esm","recipe":"1c01a:Thornswood-Content.esp"},"1c019:Thornswood-Content.esp":{"of":"3cf72:Dragonborn.esm","extra":"34d22:Skyrim.esm"},"1c01b:Thornswood-Content.esp":{"of":"3cf72:Dragonborn.esm","extra":"34cdf:Skyrim.esm","recipe":"1c01d:Thornswood-Content.esp"},"1c01c:Thornswood-Content.esp":{"of":"3cf72:Dragonborn.esm","extra":"34cdf:Skyrim.esm"},"1c01e:Thornswood-Content.esp":{"of":"64b3b:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c020:Thornswood-Content.esp"},"1c01f:Thornswood-Content.esp":{"of":"64b3b:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c021:Thornswood-Content.esp":{"of":"64b3b:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c023:Thornswood-Content.esp"},"1c022:Thornswood-Content.esp":{"of":"64b3b:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c024:Thornswood-Content.esp":{"of":"64b3c:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c026:Thornswood-Content.esp"},"1c025:Thornswood-Content.esp":{"of":"64b3c:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c027:Thornswood-Content.esp":{"of":"64b3c:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c029:Thornswood-Content.esp"},"1c028:Thornswood-Content.esp":{"of":"64b3c:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c02a:Thornswood-Content.esp":{"of":"721e8:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c02c:Thornswood-Content.esp"},"1c02b:Thornswood-Content.esp":{"of":"721e8:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c02d:Thornswood-Content.esp":{"of":"721e8:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c02f:Thornswood-Content.esp"},"1c02e:Thornswood-Content.esp":{"of":"721e8:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c030:Thornswood-Content.esp":{"of":"7224c:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c032:Thornswood-Content.esp"},"1c031:Thornswood-Content.esp":{"of":"7224c:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c033:Thornswood-Content.esp":{"of":"7224c:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c035:Thornswood-Content.esp"},"1c034:Thornswood-Content.esp":{"of":"7224c:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c036:Thornswood-Content.esp":{"of":"7224e:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c038:Thornswood-Content.esp"},"1c037:Thornswood-Content.esp":{"of":"7224e:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c039:Thornswood-Content.esp":{"of":"7224e:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c03b:Thornswood-Content.esp"},"1c03a:Thornswood-Content.esp":{"of":"7224e:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c03c:Thornswood-Content.esp":{"of":"722b0:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c03e:Thornswood-Content.esp"},"1c03d:Thornswood-Content.esp":{"of":"722b0:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c03f:Thornswood-Content.esp":{"of":"722b0:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c041:Thornswood-Content.esp"},"1c040:Thornswood-Content.esp":{"of":"722b0:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c042:Thornswood-Content.esp":{"of":"722bb:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c044:Thornswood-Content.esp"},"1c043:Thornswood-Content.esp":{"of":"722bb:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c045:Thornswood-Content.esp":{"of":"722bb:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c047:Thornswood-Content.esp"},"1c046:Thornswood-Content.esp":{"of":"722bb:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c048:Thornswood-Content.esp":{"of":"722bd:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c04a:Thornswood-Content.esp"},"1c049:Thornswood-Content.esp":{"of":"722bd:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c04b:Thornswood-Content.esp":{"of":"722bd:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c04d:Thornswood-Content.esp"},"1c04c:Thornswood-Content.esp":{"of":"722bd:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c04e:Thornswood-Content.esp":{"of":"722c2:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c050:Thornswood-Content.esp"},"1c04f:Thornswood-Content.esp":{"of":"722c2:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c051:Thornswood-Content.esp":{"of":"722c2:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c053:Thornswood-Content.esp"},"1c052:Thornswood-Content.esp":{"of":"722c2:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c054:Thornswood-Content.esp":{"of":"722c7:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c056:Thornswood-Content.esp"},"1c055:Thornswood-Content.esp":{"of":"722c7:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c057:Thornswood-Content.esp":{"of":"722c7:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c059:Thornswood-Content.esp"},"1c058:Thornswood-Content.esp":{"of":"722c7:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c05a:Thornswood-Content.esp":{"of":"810:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c05c:Thornswood-Content.esp"},"1c05b:Thornswood-Content.esp":{"of":"810:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c05d:Thornswood-Content.esp":{"of":"810:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c05f:Thornswood-Content.esp"},"1c05e:Thornswood-Content.esp":{"of":"810:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c060:Thornswood-Content.esp":{"of":"815:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c062:Thornswood-Content.esp"},"1c061:Thornswood-Content.esp":{"of":"815:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c063:Thornswood-Content.esp":{"of":"815:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c065:Thornswood-Content.esp"},"1c064:Thornswood-Content.esp":{"of":"815:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c066:Thornswood-Content.esp":{"of":"816:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c068:Thornswood-Content.esp"},"1c067:Thornswood-Content.esp":{"of":"816:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c069:Thornswood-Content.esp":{"of":"816:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c06b:Thornswood-Content.esp"},"1c06a:Thornswood-Content.esp":{"of":"816:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c06c:Thornswood-Content.esp":{"of":"817:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c06e:Thornswood-Content.esp"},"1c06d:Thornswood-Content.esp":{"of":"817:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c06f:Thornswood-Content.esp":{"of":"817:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c071:Thornswood-Content.esp"},"1c070:Thornswood-Content.esp":{"of":"817:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c072:Thornswood-Content.esp":{"of":"818:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c074:Thornswood-Content.esp"},"1c073:Thornswood-Content.esp":{"of":"818:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c075:Thornswood-Content.esp":{"of":"818:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c077:Thornswood-Content.esp"},"1c076:Thornswood-Content.esp":{"of":"818:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c078:Thornswood-Content.esp":{"of":"81c:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c07a:Thornswood-Content.esp"},"1c079:Thornswood-Content.esp":{"of":"81c:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c07b:Thornswood-Content.esp":{"of":"81c:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c07d:Thornswood-Content.esp"},"1c07c:Thornswood-Content.esp":{"of":"81c:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c07e:Thornswood-Content.esp":{"of":"8aa:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c080:Thornswood-Content.esp"},"1c07f:Thornswood-Content.esp":{"of":"8aa:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c081:Thornswood-Content.esp":{"of":"8aa:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c083:Thornswood-Content.esp"},"1c082:Thornswood-Content.esp":{"of":"8aa:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c084:Thornswood-Content.esp":{"of":"8b1:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c086:Thornswood-Content.esp"},"1c085:Thornswood-Content.esp":{"of":"8b1:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c087:Thornswood-Content.esp":{"of":"8b1:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c089:Thornswood-Content.esp"},"1c088:Thornswood-Content.esp":{"of":"8b1:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c08a:Thornswood-Content.esp":{"of":"8b3:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c08c:Thornswood-Content.esp"},"1c08b:Thornswood-Content.esp":{"of":"8b3:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c08d:Thornswood-Content.esp":{"of":"8b3:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c08f:Thornswood-Content.esp"},"1c08e:Thornswood-Content.esp":{"of":"8b3:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c090:Thornswood-Content.esp":{"of":"8e4:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c092:Thornswood-Content.esp"},"1c091:Thornswood-Content.esp":{"of":"8e4:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c093:Thornswood-Content.esp":{"of":"8e4:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c095:Thornswood-Content.esp"},"1c094:Thornswood-Content.esp":{"of":"8e4:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c096:Thornswood-Content.esp":{"of":"8ea:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c098:Thornswood-Content.esp"},"1c097:Thornswood-Content.esp":{"of":"8ea:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c099:Thornswood-Content.esp":{"of":"8ea:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c09b:Thornswood-Content.esp"},"1c09a:Thornswood-Content.esp":{"of":"8ea:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c09c:Thornswood-Content.esp":{"of":"8eb:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c09e:Thornswood-Content.esp"},"1c09d:Thornswood-Content.esp":{"of":"8eb:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c09f:Thornswood-Content.esp":{"of":"8eb:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c0a1:Thornswood-Content.esp"},"1c0a0:Thornswood-Content.esp":{"of":"8eb:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c0a2:Thornswood-Content.esp":{"of":"8f5:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c0a4:Thornswood-Content.esp"},"1c0a3:Thornswood-Content.esp":{"of":"8f5:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c0a5:Thornswood-Content.esp":{"of":"8f5:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c0a7:Thornswood-Content.esp"},"1c0a6:Thornswood-Content.esp":{"of":"8f5:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c0a8:Thornswood-Content.esp":{"of":"8f6:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c0aa:Thornswood-Content.esp"},"1c0a9:Thornswood-Content.esp":{"of":"8f6:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c0ab:Thornswood-Content.esp":{"of":"8f6:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c0ad:Thornswood-Content.esp"},"1c0ac:Thornswood-Content.esp":{"of":"8f6:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c0ae:Thornswood-Content.esp":{"of":"8f7:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c0b0:Thornswood-Content.esp"},"1c0af:Thornswood-Content.esp":{"of":"8f7:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c0b1:Thornswood-Content.esp":{"of":"8f7:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c0b3:Thornswood-Content.esp"},"1c0b2:Thornswood-Content.esp":{"of":"8f7:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c0b4:Thornswood-Content.esp":{"of":"901:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c0b6:Thornswood-Content.esp"},"1c0b5:Thornswood-Content.esp":{"of":"901:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c0b7:Thornswood-Content.esp":{"of":"901:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c0b9:Thornswood-Content.esp"},"1c0b8:Thornswood-Content.esp":{"of":"901:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c0ba:Thornswood-Content.esp":{"of":"902:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c0bc:Thornswood-Content.esp"},"1c0bb:Thornswood-Content.esp":{"of":"902:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c0bd:Thornswood-Content.esp":{"of":"902:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c0bf:Thornswood-Content.esp"},"1c0be:Thornswood-Content.esp":{"of":"902:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c0c0:Thornswood-Content.esp":{"of":"903:Gourmet.esp","extra":"34d22:Skyrim.esm","recipe":"1c0c2:Thornswood-Content.esp"},"1c0c1:Thornswood-Content.esp":{"of":"903:Gourmet.esp","extra":"34d22:Skyrim.esm"},"1c0c3:Thornswood-Content.esp":{"of":"903:Gourmet.esp","extra":"34cdf:Skyrim.esm","recipe":"1c0c5:Thornswood-Content.esp"},"1c0c4:Thornswood-Content.esp":{"of":"903:Gourmet.esp","extra":"34cdf:Skyrim.esm"},"1c0c6:Thornswood-Content.esp":{"of":"e8448:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c0c8:Thornswood-Content.esp"},"1c0c7:Thornswood-Content.esp":{"of":"e8448:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c0c9:Thornswood-Content.esp":{"of":"e8448:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c0cb:Thornswood-Content.esp"},"1c0ca:Thornswood-Content.esp":{"of":"e8448:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c0cc:Thornswood-Content.esp":{"of":"e8947:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c0ce:Thornswood-Content.esp"},"1c0cd:Thornswood-Content.esp":{"of":"e8947:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c0cf:Thornswood-Content.esp":{"of":"e8947:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c0d1:Thornswood-Content.esp"},"1c0d0:Thornswood-Content.esp":{"of":"e8947:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c0d2:Thornswood-Content.esp":{"of":"eba01:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c0d4:Thornswood-Content.esp"},"1c0d3:Thornswood-Content.esp":{"of":"eba01:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c0d5:Thornswood-Content.esp":{"of":"eba01:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c0d7:Thornswood-Content.esp"},"1c0d6:Thornswood-Content.esp":{"of":"eba01:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c0d8:Thornswood-Content.esp":{"of":"eba02:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c0da:Thornswood-Content.esp"},"1c0d9:Thornswood-Content.esp":{"of":"eba02:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c0db:Thornswood-Content.esp":{"of":"eba02:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c0dd:Thornswood-Content.esp"},"1c0dc:Thornswood-Content.esp":{"of":"eba02:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c0de:Thornswood-Content.esp":{"of":"f4314:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c0e0:Thornswood-Content.esp"},"1c0df:Thornswood-Content.esp":{"of":"f4314:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c0e1:Thornswood-Content.esp":{"of":"f4314:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c0e3:Thornswood-Content.esp"},"1c0e2:Thornswood-Content.esp":{"of":"f4314:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c0e4:Thornswood-Content.esp":{"of":"f4315:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c0e6:Thornswood-Content.esp"},"1c0e5:Thornswood-Content.esp":{"of":"f4315:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c0e7:Thornswood-Content.esp":{"of":"f4315:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c0e9:Thornswood-Content.esp"},"1c0e8:Thornswood-Content.esp":{"of":"f4315:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c0ea:Thornswood-Content.esp":{"of":"f431b:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c0ec:Thornswood-Content.esp"},"1c0eb:Thornswood-Content.esp":{"of":"f431b:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c0ed:Thornswood-Content.esp":{"of":"f431b:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c0ef:Thornswood-Content.esp"},"1c0ee:Thornswood-Content.esp":{"of":"f431b:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c0f0:Thornswood-Content.esp":{"of":"f431c:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c0f2:Thornswood-Content.esp"},"1c0f1:Thornswood-Content.esp":{"of":"f431c:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c0f3:Thornswood-Content.esp":{"of":"f431c:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c0f5:Thornswood-Content.esp"},"1c0f4:Thornswood-Content.esp":{"of":"f431c:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c0f6:Thornswood-Content.esp":{"of":"f431d:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c0f8:Thornswood-Content.esp"},"1c0f7:Thornswood-Content.esp":{"of":"f431d:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c0f9:Thornswood-Content.esp":{"of":"f431d:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c0fb:Thornswood-Content.esp"},"1c0fa:Thornswood-Content.esp":{"of":"f431d:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c0fc:Thornswood-Content.esp":{"of":"f431e:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c0fe:Thornswood-Content.esp"},"1c0fd:Thornswood-Content.esp":{"of":"f431e:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c0ff:Thornswood-Content.esp":{"of":"f431e:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c101:Thornswood-Content.esp"},"1c100:Thornswood-Content.esp":{"of":"f431e:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"1c102:Thornswood-Content.esp":{"of":"f4320:Skyrim.esm","extra":"34d22:Skyrim.esm","recipe":"1c104:Thornswood-Content.esp"},"1c103:Thornswood-Content.esp":{"of":"f4320:Skyrim.esm","extra":"34d22:Skyrim.esm"},"1c105:Thornswood-Content.esp":{"of":"f4320:Skyrim.esm","extra":"34cdf:Skyrim.esm","recipe":"1c107:Thornswood-Content.esp"},"1c106:Thornswood-Content.esp":{"of":"f4320:Skyrim.esm","extra":"34cdf:Skyrim.esm"},"60017a:Thornswood-Content.esp":{"of":"89a:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm","recipe":"d0f710:Thornswood-Content.esp"},"6004b2:Thornswood-Content.esp":{"of":"87e:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm","recipe":"c95215:Thornswood-Content.esp"},"60c755:Thornswood-Content.esp":{"of":"89a:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm"},"61e27e:Thornswood-Content.esp":{"of":"887:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm","recipe":"843586:Thornswood-Content.esp"},"627a4c:Thornswood-Content.esp":{"of":"88d:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm"},"635889:Thornswood-Content.esp":{"of":"89a:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm"},"643c84:Thornswood-Content.esp":{"of":"87a:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm","recipe":"cfd8b6:Thornswood-Content.esp"},"64cd2d:Thornswood-Content.esp":{"of":"87f:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm"},"668f46:Thornswood-Content.esp":{"of":"880:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm","recipe":"d1b0a9:Thornswood-Content.esp"},"66ae4c:Thornswood-Content.esp":{"of":"87e:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm","recipe":"ad90b9:Thornswood-Content.esp"},"67fc43:Thornswood-Content.esp":{"of":"87f:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm"},"6b50c9:Thornswood-Content.esp":{"of":"883:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm","recipe":"7e6b3f:Thornswood-Content.esp"},"6bad0a:Thornswood-Content.esp":{"of":"87a:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm"},"6e6a61:Thornswood-Content.esp":{"of":"8a5:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm"},"70704b:Thornswood-Content.esp":{"of":"87a:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm"},"7310bd:Thornswood-Content.esp":{"of":"881:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm","recipe":"8b07d2:Thornswood-Content.esp"},"732e68:Thornswood-Content.esp":{"of":"3541:HearthFires.esm","extra":"34d22:Skyrim.esm","recipe":"c00627:Thornswood-Content.esp"},"76fb12:Thornswood-Content.esp":{"of":"87b:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm","recipe":"c24a93:Thornswood-Content.esp"},"7be8fd:Thornswood-Content.esp":{"of":"88d:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm","recipe":"862f68:Thornswood-Content.esp"},"7c95cd:Thornswood-Content.esp":{"of":"87e:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm"},"7e13c5:Thornswood-Content.esp":{"of":"88d:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm","recipe":"a8fb6e:Thornswood-Content.esp"},"814d4e:Thornswood-Content.esp":{"of":"87c:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm"},"827341:Thornswood-Content.esp":{"of":"886:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm"},"851332:Thornswood-Content.esp":{"of":"887:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm"},"8a173d:Thornswood-Content.esp":{"of":"8a5:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm","recipe":"bcceb7:Thornswood-Content.esp"},"8b5fec:Thornswood-Content.esp":{"of":"87b:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm","recipe":"988888:Thornswood-Content.esp"},"8bb6cc:Thornswood-Content.esp":{"of":"8a5:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm"},"8e4f5e:Thornswood-Content.esp":{"of":"88d:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm"},"8f66f9:Thornswood-Content.esp":{"of":"87e:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm"},"925f8a:Thornswood-Content.esp":{"of":"883:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm"},"93e786:Thornswood-Content.esp":{"of":"88f:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm"},"943b79:Thornswood-Content.esp":{"of":"880:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm","recipe":"d5643f:Thornswood-Content.esp"},"962f47:Thornswood-Content.esp":{"of":"880:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm"},"968f7d:Thornswood-Content.esp":{"of":"886:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm","recipe":"7bdda9:Thornswood-Content.esp"},"a210ff:Thornswood-Content.esp":{"of":"88f:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm","recipe":"61b2eb:Thornswood-Content.esp"},"a53956:Thornswood-Content.esp":{"of":"886:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm"},"a9ccd9:Thornswood-Content.esp":{"of":"89a:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm","recipe":"a8c51a:Thornswood-Content.esp"},"ac18ea:Thornswood-Content.esp":{"of":"883:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm","recipe":"bbbbc2:Thornswood-Content.esp"},"b07e8f:Thornswood-Content.esp":{"of":"3541:HearthFires.esm","extra":"34cdf:Skyrim.esm","recipe":"64b92e:Thornswood-Content.esp"},"b3b816:Thornswood-Content.esp":{"of":"881:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm","recipe":"cfffff:Thornswood-Content.esp"},"b5247c:Thornswood-Content.esp":{"of":"87f:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm","recipe":"7b8d93:Thornswood-Content.esp"},"b71910:Thornswood-Content.esp":{"of":"883:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm"},"bc701a:Thornswood-Content.esp":{"of":"8a5:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm","recipe":"7d3585:Thornswood-Content.esp"},"bed346:Thornswood-Content.esp":{"of":"87b:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm"},"bfdcfc:Thornswood-Content.esp":{"of":"87c:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm","recipe":"8a736e:Thornswood-Content.esp"},"c0861c:Thornswood-Content.esp":{"of":"880:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm"},"c21ded:Thornswood-Content.esp":{"of":"87b:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm"},"c2637a:Thornswood-Content.esp":{"of":"87c:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm"},"c2a0b3:Thornswood-Content.esp":{"of":"3541:HearthFires.esm","extra":"34d22:Skyrim.esm"},"c5f6bc:Thornswood-Content.esp":{"of":"88f:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm","recipe":"cacd58:Thornswood-Content.esp"},"c8b4b0:Thornswood-Content.esp":{"of":"87a:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm","recipe":"bd4bba:Thornswood-Content.esp"},"c92fda:Thornswood-Content.esp":{"of":"886:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm","recipe":"a5b261:Thornswood-Content.esp"},"c975fb:Thornswood-Content.esp":{"of":"87f:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm","recipe":"b08d94:Thornswood-Content.esp"},"cf3400:Thornswood-Content.esp":{"of":"88f:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm"},"d28245:Thornswood-Content.esp":{"of":"881:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm"},"d6eeb1:Thornswood-Content.esp":{"of":"887:ccBGSSSE001-Fish.esm","extra":"34d22:Skyrim.esm"},"d8da51:Thornswood-Content.esp":{"of":"87c:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm","recipe":"d9386f:Thornswood-Content.esp"},"d98073:Thornswood-Content.esp":{"of":"3541:HearthFires.esm","extra":"34cdf:Skyrim.esm"},"da07b8:Thornswood-Content.esp":{"of":"881:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm"},"da62b5:Thornswood-Content.esp":{"of":"887:ccBGSSSE001-Fish.esm","extra":"34cdf:Skyrim.esm","recipe":"9d477a:Thornswood-Content.esp"}},"recipes":{"353d:HearthFires.esm":"3542:HearthFires.esm","353e:HearthFires.esm":"3543:HearthFires.esm","353f:HearthFires.esm":"3544:HearthFires.esm","3541:HearthFires.esm":"8ae:ccBGSSSE001-Fish.esm","3cd5b:Dragonborn.esm":"3cd5d:Dragonborn.esm","3cf72:Dragonborn.esm":"81e:Gourmet.esp","64b3b:Skyrim.esm":"f4310:Skyrim.esm","64b3c:Skyrim.esm":"8af:Gourmet.esp","721e8:Skyrim.esm":"f4309:Skyrim.esm","7224c:Skyrim.esm":"f430a:Skyrim.esm","7224e:Skyrim.esm":"f430b:Skyrim.esm","722b0:Skyrim.esm":"f430c:Skyrim.esm","722bb:Skyrim.esm":"f430d:Skyrim.esm","722bd:Skyrim.esm":"f4311:Skyrim.esm","722c2:Skyrim.esm":"f430f:Skyrim.esm","722c7:Skyrim.esm":"f430e:Skyrim.esm","810:Gourmet.esp":"811:Gourmet.esp","815:Gourmet.esp":"813:Gourmet.esp","816:Gourmet.esp":"81b:Gourmet.esp","817:Gourmet.esp":"81a:Gourmet.esp","818:Gourmet.esp":"819:Gourmet.esp","81c:Gourmet.esp":"81d:Gourmet.esp","87a:ccBGSSSE001-Fish.esm":"8b0:ccBGSSSE001-Fish.esm","87b:ccBGSSSE001-Fish.esm":"8b1:ccBGSSSE001-Fish.esm","87c:ccBGSSSE001-Fish.esm":"8b2:ccBGSSSE001-Fish.esm","87e:ccBGSSSE001-Fish.esm":"8b4:ccBGSSSE001-Fish.esm","87f:ccBGSSSE001-Fish.esm":"8b5:ccBGSSSE001-Fish.esm","880:ccBGSSSE001-Fish.esm":"8b6:ccBGSSSE001-Fish.esm","881:ccBGSSSE001-Fish.esm":"8b7:ccBGSSSE001-Fish.esm","883:ccBGSSSE001-Fish.esm":"8b9:ccBGSSSE001-Fish.esm","886:ccBGSSSE001-Fish.esm":"8aa:ccBGSSSE001-Fish.esm","887:ccBGSSSE001-Fish.esm":"8a9:ccBGSSSE001-Fish.esm","88d:ccBGSSSE001-Fish.esm":"8ac:ccBGSSSE001-Fish.esm","88f:ccBGSSSE001-Fish.esm":"8af:ccBGSSSE001-Fish.esm","89a:ccBGSSSE001-Fish.esm":"8fa:ccBGSSSE001-Fish.esm","8a5:ccBGSSSE001-Fish.esm":"8ab:ccBGSSSE001-Fish.esm","8aa:Gourmet.esp":"8ab:Gourmet.esp","8b1:Gourmet.esp":"8bb:Gourmet.esp","8b3:Gourmet.esp":"8ba:Gourmet.esp","8e4:Gourmet.esp":"8e5:Gourmet.esp","8ea:Gourmet.esp":"8ec:Gourmet.esp","8eb:Gourmet.esp":"8ed:Gourmet.esp","8f5:Gourmet.esp":"8f8:Gourmet.esp","8f6:Gourmet.esp":"8f9:Gourmet.esp","8f7:Gourmet.esp":"8fa:Gourmet.esp","901:Gourmet.esp":"904:Gourmet.esp","902:Gourmet.esp":"905:Gourmet.esp","903:Gourmet.esp":"906:Gourmet.esp","e8448:Skyrim.esm":"8ad:Gourmet.esp","e8947:Skyrim.esm":"f4308:Skyrim.esm","eba01:Skyrim.esm":"f4312:Skyrim.esm","eba02:Skyrim.esm":"3cd5c:Dragonborn.esm","f4314:Skyrim.esm":"f4313:Skyrim.esm","f4315:Skyrim.esm":"f4316:Skyrim.esm","f431b:Skyrim.esm":"f431a:Skyrim.esm","f431c:Skyrim.esm":"f4318:Skyrim.esm","f431d:Skyrim.esm":"f4317:Skyrim.esm","f431e:Skyrim.esm":"f4319:Skyrim.esm","f4320:Skyrim.esm":"812:Gourmet.esp"}},"quality":{"burnt":"19000:Thornswood-Content.esp","fine":{"117ff:HearthFires.esm":"19031:Thornswood-Content.esp","11801:HearthFires.esm":"19032:Thornswood-Content.esp","1a010:Thornswood-Content.esp":"1a030:Thornswood-Content.esp","1a011:Thornswood-Content.esp":"1a031:Thornswood-Content.esp","1a012:Thornswood-Content.esp":"1a032:Thornswood-Content.esp","1a013:Thornswood-Content.esp":"1a033:Thornswood-Content.esp","1c000:Thornswood-Content.esp":"1c001:Thornswood-Content.esp","1c003:Thornswood-Content.esp":"1c004:Thornswood-Content.esp","1c006:Thornswood-Content.esp":"1c007:Thornswood-Content.esp","1c009:Thornswood-Content.esp":"1c00a:Thornswood-Content.esp","1c00c:Thornswood-Content.esp":"1c00d:Thornswood-Content.esp","1c00f:Thornswood-Content.esp":"1c010:Thornswood-Content.esp","1c012:Thornswood-Content.esp":"1c013:Thornswood-Content.esp","1c015:Thornswood-Content.esp":"1c016:Thornswood-Content.esp","1c018:Thornswood-Content.esp":"1c019:Thornswood-Content.esp","1c01b:Thornswood-Content.esp":"1c01c:Thornswood-Content.esp","1c01e:Thornswood-Content.esp":"1c01f:Thornswood-Content.esp","1c021:Thornswood-Content.esp":"1c022:Thornswood-Content.esp","1c024:Thornswood-Content.esp":"1c025:Thornswood-Content.esp","1c027:Thornswood-Content.esp":"1c028:Thornswood-Content.esp","1c02a:Thornswood-Content.esp":"1c02b:Thornswood-Content.esp","1c02d:Thornswood-Content.esp":"1c02e:Thornswood-Content.esp","1c030:Thornswood-Content.esp":"1c031:Thornswood-Content.esp","1c033:Thornswood-Content.esp":"1c034:Thornswood-Content.esp","1c036:Thornswood-Content.esp":"1c037:Thornswood-Content.esp","1c039:Thornswood-Content.esp":"1c03a:Thornswood-Content.esp","1c03c:Thornswood-Content.esp":"1c03d:Thornswood-Content.esp","1c03f:Thornswood-Content.esp":"1c040:Thornswood-Content.esp","1c042:Thornswood-Content.esp":"1c043:Thornswood-Content.esp","1c045:Thornswood-Content.esp":"1c046:Thornswood-Content.esp","1c048:Thornswood-Content.esp":"1c049:Thornswood-Content.esp","1c04b:Thornswood-Content.esp":"1c04c:Thornswood-Content.esp","1c04e:Thornswood-Content.esp":"1c04f:Thornswood-Content.esp","1c051:Thornswood-Content.esp":"1c052:Thornswood-Content.esp","1c054:Thornswood-Content.esp":"1c055:Thornswood-Content.esp","1c057:Thornswood-Content.esp":"1c058:Thornswood-Content.esp","1c05a:Thornswood-Content.esp":"1c05b:Thornswood-Content.esp","1c05d:Thornswood-Content.esp":"1c05e:Thornswood-Content.esp","1c060:Thornswood-Content.esp":"1c061:Thornswood-Content.esp","1c063:Thornswood-Content.esp":"1c064:Thornswood-Content.esp","1c066:Thornswood-Content.esp":"1c067:Thornswood-Content.esp","1c069:Thornswood-Content.esp":"1c06a:Thornswood-Content.esp","1c06c:Thornswood-Content.esp":"1c06d:Thornswood-Content.esp","1c06f:Thornswood-Content.esp":"1c070:Thornswood-Content.esp","1c072:Thornswood-Content.esp":"1c073:Thornswood-Content.esp","1c075:Thornswood-Content.esp":"1c076:Thornswood-Content.esp","1c078:Thornswood-Content.esp":"1c079:Thornswood-Content.esp","1c07b:Thornswood-Content.esp":"1c07c:Thornswood-Content.esp","1c07e:Thornswood-Content.esp":"1c07f:Thornswood-Content.esp","1c081:Thornswood-Content.esp":"1c082:Thornswood-Content.esp","1c084:Thornswood-Content.esp":"1c085:Thornswood-Content.esp","1c087:Thornswood-Content.esp":"1c088:Thornswood-Content.esp","1c08a:Thornswood-Content.esp":"1c08b:Thornswood-Content.esp","1c08d:Thornswood-Content.esp":"1c08e:Thornswood-Content.esp","1c090:Thornswood-Content.esp":"1c091:Thornswood-Content.esp","1c093:Thornswood-Content.esp":"1c094:Thornswood-Content.esp","1c096:Thornswood-Content.esp":"1c097:Thornswood-Content.esp","1c099:Thornswood-Content.esp":"1c09a:Thornswood-Content.esp","1c09c:Thornswood-Content.esp":"1c09d:Thornswood-Content.esp","1c09f:Thornswood-Content.esp":"1c0a0:Thornswood-Content.esp","1c0a2:Thornswood-Content.esp":"1c0a3:Thornswood-Content.esp","1c0a5:Thornswood-Content.esp":"1c0a6:Thornswood-Content.esp","1c0a8:Thornswood-Content.esp":"1c0a9:Thornswood-Content.esp","1c0ab:Thornswood-Content.esp":"1c0ac:Thornswood-Content.esp","1c0ae:Thornswood-Content.esp":"1c0af:Thornswood-Content.esp","1c0b1:Thornswood-Content.esp":"1c0b2:Thornswood-Content.esp","1c0b4:Thornswood-Content.esp":"1c0b5:Thornswood-Content.esp","1c0b7:Thornswood-Content.esp":"1c0b8:Thornswood-Content.esp","1c0ba:Thornswood-Content.esp":"1c0bb:Thornswood-Content.esp","1c0bd:Thornswood-Content.esp":"1c0be:Thornswood-Content.esp","1c0c0:Thornswood-Content.esp":"1c0c1:Thornswood-Content.esp","1c0c3:Thornswood-Content.esp":"1c0c4:Thornswood-Content.esp","1c0c6:Thornswood-Content.esp":"1c0c7:Thornswood-Content.esp","1c0c9:Thornswood-Content.esp":"1c0ca:Thornswood-Content.esp","1c0cc:Thornswood-Content.esp":"1c0cd:Thornswood-Content.esp","1c0cf:Thornswood-Content.esp":"1c0d0:Thornswood-Content.esp","1c0d2:Thornswood-Content.esp":"1c0d3:Thornswood-Content.esp","1c0d5:Thornswood-Content.esp":"1c0d6:Thornswood-Content.esp","1c0d8:Thornswood-Content.esp":"1c0d9:Thornswood-Content.esp","1c0db:Thornswood-Content.esp":"1c0dc:Thornswood-Content.esp","1c0de:Thornswood-Content.esp":"1c0df:Thornswood-Content.esp","1c0e1:Thornswood-Content.esp":"1c0e2:Thornswood-Content.esp","1c0e4:Thornswood-Content.esp":"1c0e5:Thornswood-Content.esp","1c0e7:Thornswood-Content.esp":"1c0e8:Thornswood-Content.esp","1c0ea:Thornswood-Content.esp":"1c0eb:Thornswood-Content.esp","1c0ed:Thornswood-Content.esp":"1c0ee:Thornswood-Content.esp","1c0f0:Thornswood-Content.esp":"1c0f1:Thornswood-Content.esp","1c0f3:Thornswood-Content.esp":"1c0f4:Thornswood-Content.esp","1c0f6:Thornswood-Content.esp":"1c0f7:Thornswood-Content.esp","1c0f9:Thornswood-Content.esp":"1c0fa:Thornswood-Content.esp","1c0fc:Thornswood-Content.esp":"1c0fd:Thornswood-Content.esp","1c0ff:Thornswood-Content.esp":"1c100:Thornswood-Content.esp","1c102:Thornswood-Content.esp":"1c103:Thornswood-Content.esp","1c105:Thornswood-Content.esp":"1c106:Thornswood-Content.esp","3533:HearthFires.esm":"19029:Thornswood-Content.esp","3537:HearthFires.esm":"1902a:Thornswood-Content.esp","3539:HearthFires.esm":"1902b:Thornswood-Content.esp","353a:HearthFires.esm":"1902c:Thornswood-Content.esp","353b:HearthFires.esm":"1902d:Thornswood-Content.esp","353d:HearthFires.esm":"1902e:Thornswood-Content.esp","353e:HearthFires.esm":"1902f:Thornswood-Content.esp","353f:HearthFires.esm":"19030:Thornswood-Content.esp","3541:HearthFires.esm":"8e9a03:Thornswood-Content.esp","3cd5b:Dragonborn.esm":"19010:Thornswood-Content.esp","3cf72:Dragonborn.esm":"19011:Thornswood-Content.esp","60017a:Thornswood-Content.esp":"635889:Thornswood-Content.esp","6004b2:Thornswood-Content.esp":"7c95cd:Thornswood-Content.esp","61e27e:Thornswood-Content.esp":"d6eeb1:Thornswood-Content.esp","643c84:Thornswood-Content.esp":"6bad0a:Thornswood-Content.esp","64b30:Skyrim.esm":"19033:Thornswood-Content.esp","64b38:Skyrim.esm":"19034:Thornswood-Content.esp","64b3a:Skyrim.esm":"19035:Thornswood-Content.esp","64b3b:Skyrim.esm":"19036:Thornswood-Content.esp","64b3c:Skyrim.esm":"19037:Thornswood-Content.esp","64b3d:Skyrim.esm":"19038:Thornswood-Content.esp","64b3e:Skyrim.esm":"19039:Thornswood-Content.esp","64b43:Skyrim.esm":"1903a:Thornswood-Content.esp","65c97:Skyrim.esm":"1903b:Thornswood-Content.esp","668f46:Thornswood-Content.esp":"962f47:Thornswood-Content.esp","66ae4c:Thornswood-Content.esp":"8f66f9:Thornswood-Content.esp","6b50c9:Thornswood-Content.esp":"925f8a:Thornswood-Content.esp","721e8:Skyrim.esm":"1903c:Thornswood-Content.esp","7224c:Skyrim.esm":"1903d:Thornswood-Content.esp","7224e:Skyrim.esm":"1903e:Thornswood-Content.esp","722b0:Skyrim.esm":"1903f:Thornswood-Content.esp","722bb:Skyrim.esm":"19040:Thornswood-Content.esp","722bd:Skyrim.esm":"19041:Thornswood-Content.esp","722c2:Skyrim.esm":"19042:Thornswood-Content.esp","722c7:Skyrim.esm":"19043:Thornswood-Content.esp","7310bd:Thornswood-Content.esp":"da07b8:Thornswood-Content.esp","732e68:Thornswood-Content.esp":"c2a0b3:Thornswood-Content.esp","76fb12:Thornswood-Content.esp":"bed346:Thornswood-Content.esp","7be8fd:Thornswood-Content.esp":"627a4c:Thornswood-Content.esp","7e13c5:Thornswood-Content.esp":"8e4f5e:Thornswood-Content.esp","80d:Gourmet.esp":"19012:Thornswood-Content.esp","810:Gourmet.esp":"19013:Thornswood-Content.esp","815:Gourmet.esp":"19014:Thornswood-Content.esp","816:Gourmet.esp":"19015:Thornswood-Content.esp","817:Gourmet.esp":"19016:Thornswood-Content.esp","818:Gourmet.esp":"19017:Thornswood-Content.esp","81c:Gourmet.esp":"19018:Thornswood-Content.esp","87a:ccBGSSSE001-Fish.esm":"917f39:Thornswood-Content.esp","87b:ccBGSSSE001-Fish.esm":"682b4f:Thornswood-Content.esp","87c:ccBGSSSE001-Fish.esm":"6ce37d:Thornswood-Content.esp","87e:ccBGSSSE001-Fish.esm":"9644dd:Thornswood-Content.esp","87f:ccBGSSSE001-Fish.esm":"88985a:Thornswood-Content.esp","880:ccBGSSSE001-Fish.esm":"6502ca:Thornswood-Content.esp","881:ccBGSSSE001-Fish.esm":"bd8d5c:Thornswood-Content.esp","883:ccBGSSSE001-Fish.esm":"9fc1ae:Thornswood-Content.esp","886:ccBGSSSE001-Fish.esm":"8d5d84:Thornswood-Content.esp","887:ccBGSSSE001-Fish.esm":"af4f27:Thornswood-Content.esp","88d:ccBGSSSE001-Fish.esm":"7ec2bc:Thornswood-Content.esp","88f:ccBGSSSE001-Fish.esm":"7e9272:Thornswood-Content.esp","89a:ccBGSSSE001-Fish.esm":"be42e5:Thornswood-Content.esp","8a173d:Thornswood-Content.esp":"8bb6cc:Thornswood-Content.esp","8a5:ccBGSSSE001-Fish.esm":"c7004d:Thornswood-Content.esp","8aa:Gourmet.esp":"19019:Thornswood-Content.esp","8b1:Gourmet.esp":"1901a:Thornswood-Content.esp","8b3:Gourmet.esp":"1901b:Thornswood-Content.esp","8b5fec:Thornswood-Content.esp":"c21ded:Thornswood-Content.esp","8e2:Gourmet.esp":"1901c:Thornswood-Content.esp","8e4:Gourmet.esp":"1901d:Thornswood-Content.esp","8ea:Gourmet.esp":"1901e:Thornswood-Content.esp","8eb:Gourmet.esp":"1901f:Thornswood-Content.esp","8f5:Gourmet.esp":"19020:Thornswood-Content.esp","8f6:Gourmet.esp":"19021:Thornswood-Content.esp","8f7:Gourmet.esp":"19022:Thornswood-Content.esp","901:Gourmet.esp":"19023:Thornswood-Content.esp","902:Gourmet.esp":"19024:Thornswood-Content.esp","903:Gourmet.esp":"19025:Thornswood-Content.esp","943b79:Thornswood-Content.esp":"c0861c:Thornswood-Content.esp","968f7d:Thornswood-Content.esp":"a53956:Thornswood-Content.esp","981:Gourmet.esp":"19026:Thornswood-Content.esp","9db:HearthFires.esm":"19027:Thornswood-Content.esp","9dc:HearthFires.esm":"19028:Thornswood-Content.esp","a210ff:Thornswood-Content.esp":"cf3400:Thornswood-Content.esp","a9ccd9:Thornswood-Content.esp":"60c755:Thornswood-Content.esp","ac18ea:Thornswood-Content.esp":"b71910:Thornswood-Content.esp","b07e8f:Thornswood-Content.esp":"d98073:Thornswood-Content.esp","b3b816:Thornswood-Content.esp":"d28245:Thornswood-Content.esp","b5247c:Thornswood-Content.esp":"67fc43:Thornswood-Content.esp","bc701a:Thornswood-Content.esp":"6e6a61:Thornswood-Content.esp","bfdcfc:Thornswood-Content.esp":"814d4e:Thornswood-Content.esp","c5f6bc:Thornswood-Content.esp":"93e786:Thornswood-Content.esp","c8b4b0:Thornswood-Content.esp":"70704b:Thornswood-Content.esp","c92fda:Thornswood-Content.esp":"827341:Thornswood-Content.esp","c975fb:Thornswood-Content.esp":"64cd2d:Thornswood-Content.esp","d8da51:Thornswood-Content.esp":"c2637a:Thornswood-Content.esp","da62b5:Thornswood-Content.esp":"851332:Thornswood-Content.esp","e8448:Skyrim.esm":"19044:Thornswood-Content.esp","e8947:Skyrim.esm":"19045:Thornswood-Content.esp","eba01:Skyrim.esm":"19046:Thornswood-Content.esp","eba02:Skyrim.esm":"19047:Thornswood-Content.esp","f4314:Skyrim.esm":"19048:Thornswood-Content.esp","f4315:Skyrim.esm":"19049:Thornswood-Content.esp","f431b:Skyrim.esm":"1904a:Thornswood-Content.esp","f431c:Skyrim.esm":"1904b:Thornswood-Content.esp","f431d:Skyrim.esm":"1904c:Thornswood-Content.esp","f431e:Skyrim.esm":"1904d:Thornswood-Content.esp","f4320:Skyrim.esm":"1904e:Thornswood-Content.esp"}},"feasts":{"1a010:Thornswood-Content.esp":"stamina","1a011:Thornswood-Content.esp":"guard","1a012:Thornswood-Content.esp":"stamina","1a013:Thornswood-Content.esp":"warm"},"inSeason":{"45c28:Skyrim.esm":["spring","summer"],"6ac4a:Skyrim.esm":["summer","autumn"],"1b3bd:Skyrim.esm":["autumn","winter"],"5076e:Skyrim.esm":["winter","spring"]},"spoil":{"days":{"raw":7,"ingredient":7,"cooked":14,"soup":14,"prepared":14,"feast":14},"keeps":{"10394d:Skyrim.esm":"Honey","14dc4:Dawnguard.esm":"Soul Husk","3538:HearthFires.esm":"Sack of Flour","64b31:Skyrim.esm":"Goat Cheese Wedge","64b32:Skyrim.esm":"Eidar Cheese Wedge","64b33:Skyrim.esm":"Goat Cheese Wheel","64b34:Skyrim.esm":"Eidar Cheese Wheel","64b35:Skyrim.esm":"Sliced Goat Cheese Wheel","64b36:Skyrim.esm":"Sliced Eidar Cheese Wheel","64b39:Skyrim.esm":"Long Taffy Treat","669a3:Skyrim.esm":"Mammoth Cheese Bowl","cadfb:Skyrim.esm":"Spiced Beef"},"extra":{"3534:HearthFires.esm":7,"353c:HearthFires.esm":14,"19000:Thornswood-Content.esp":14},"preserve":["raw"],"salt":"34cdf:Skyrim.esm","firewood":"6f993:Skyrim.esm","spoiled":"19100:Thornswood-Content.esp","names":{"10211a:Skyrim.esm":"Mammoth Snout","10d666:Skyrim.esm":"Gourd","117ff:HearthFires.esm":"Jazbay Dumpling","11801:HearthFires.esm":"Snowberry Dumpling","19000:Thornswood-Content.esp":"Burnt Meal","19010:Thornswood-Content.esp":"Fine Ash Yam Soup","19011:Thornswood-Content.esp":"Fine Cooked Boar Meat","19012:Thornswood-Content.esp":"Fine Juniper Berry Dumpling","19013:Thornswood-Content.esp":"Fine Mammoth Cheese Fondue","19014:Thornswood-Content.esp":"Fine Eidar Cheese Fondue","19015:Thornswood-Content.esp":"Fine Ash Hopper Stew","19016:Thornswood-Content.esp":"Fine Boar Stew","19017:Thornswood-Content.esp":"Fine Mammoth Stew","19018:Thornswood-Content.esp":"Fine Goat Stew","19019:Thornswood-Content.esp":"Fine Cooked Dog","1901a:Thornswood-Content.esp":"Fine Gourd Soup","1901b:Thornswood-Content.esp":"Fine Carrot Soup","1901c:Thornswood-Content.esp":"Fine Roasted Carrots","1901d:Thornswood-Content.esp":"Fine Roasted Yams","1901e:Thornswood-Content.esp":"Fine Rabbit Stew","1901f:Thornswood-Content.esp":"Fine Pheasant Stew","19020:Thornswood-Content.esp":"Fine Mushroom Stew","19021:Thornswood-Content.esp":"Fine Wild Mushroom Stew","19022:Thornswood-Content.esp":"Fine Glowing Mushroom Stew","19023:Thornswood-Content.esp":"Fine Roasted Mushrooms","19024:Thornswood-Content.esp":"Fine Roasted Wild Mushrooms","19025:Thornswood-Content.esp":"Fine Roasted Glowing Mushroom","19026:Thornswood-Content.esp":"Fine Jelly Dumpling","19027:Thornswood-Content.esp":"Fine Braided Bread","19028:Thornswood-Content.esp":"Fine Garlic Bread","19029:Thornswood-Content.esp":"Fine Apple Dumpling","1902a:Thornswood-Content.esp":"Fine Potato Bread","1902b:Thornswood-Content.esp":"Fine Juniper Berry Crostata","1902c:Thornswood-Content.esp":"Fine Jazbay Crostata","1902d:Thornswood-Content.esp":"Fine Snowberry Crostata","1902e:Thornswood-Content.esp":"Fine Potato Soup","1902f:Thornswood-Content.esp":"Fine Clam Chowder","19030:Thornswood-Content.esp":"Fine Steamed Mudcrab Legs","19031:Thornswood-Content.esp":"Fine Jazbay Dumpling","19032:Thornswood-Content.esp":"Fine Snowberry Dumpling","19033:Thornswood-Content.esp":"Fine Boiled Creme Treat","19034:Thornswood-Content.esp":"Fine Honey Nut Treat","19035:Thornswood-Content.esp":"Fine Baked Potatoes","19036:Thornswood-Content.esp":"Fine Salmon Steak","19037:Thornswood-Content.esp":"Fine Slaughterfish Steak","19038:Thornswood-Content.esp":"Fine Sweet Roll","19039:Thornswood-Content.esp":"Fine Grilled Leeks","1903a:Thornswood-Content.esp":"Fine Apple Pie","1903b:Thornswood-Content.esp":"Fine Bread Loaf","1903c:Thornswood-Content.esp":"Fine Cooked Beef","1903d:Thornswood-Content.esp":"Fine Goat Roast","1903e:Thornswood-Content.esp":"Fine Horker Loaf","1903f:Thornswood-Content.esp":"Fine Horse Haunch","19040:Thornswood-Content.esp":"Fine Mammoth Steak","19041:Thornswood-Content.esp":"Fine Venison Chop","19042:Thornswood-Content.esp":"Fine Rabbit Haunch","19043:Thornswood-Content.esp":"Fine Pheasant Roast","19044:Thornswood-Content.esp":"Fine Cooked Skeever","19045:Thornswood-Content.esp":"Fine Grilled Chicken Breast","19046:Thornswood-Content.esp":"Fine Cabbage and Tomato Soup","19047:Thornswood-Content.esp":"Fine Cabbage Soup","19048:Thornswood-Content.esp":"Fine Beef Stew","19049:Thornswood-Content.esp":"Fine Horker Stew","1904a:Thornswood-Content.esp":"Fine Cabbage Potato Soup","1904b:Thornswood-Content.esp":"Fine Tomato Soup","1904c:Thornswood-Content.esp":"Fine Venison Stew","1904d:Thornswood-Content.esp":"Fine Vegetable Soup","1904e:Thornswood-Content.esp":"Fine Goat Cheese Fondue","1a010:Thornswood-Content.esp":"First Planting Loaf","1a011:Thornswood-Content.esp":"Midyear Jazbay Tart","1a012:Thornswood-Content.esp":"Harvest's End Roast","1a013:Thornswood-Content.esp":"Saturalia Spice Cake","1a030:Thornswood-Content.esp":"Fine First Planting Loaf","1a031:Thornswood-Content.esp":"Fine Midyear Jazbay Tart","1a032:Thornswood-Content.esp":"Fine Harvest's End Roast","1a033:Thornswood-Content.esp":"Fine Saturalia Spice Cake","1c000:Thornswood-Content.esp":"Garlic Potato Soup","1c001:Thornswood-Content.esp":"Fine Garlic Potato Soup","1c003:Thornswood-Content.esp":"Salted Potato Soup","1c004:Thornswood-Content.esp":"Fine Salted Potato Soup","1c006:Thornswood-Content.esp":"Garlic Clam Chowder","1c007:Thornswood-Content.esp":"Fine Garlic Clam Chowder","1c009:Thornswood-Content.esp":"Salted Clam Chowder","1c00a:Thornswood-Content.esp":"Fine Salted Clam Chowder","1c00c:Thornswood-Content.esp":"Garlic Steamed Mudcrab Legs","1c00d:Thornswood-Content.esp":"Fine Garlic Steamed Mudcrab Legs","1c00f:Thornswood-Content.esp":"Salted Steamed Mudcrab Legs","1c010:Thornswood-Content.esp":"Fine Salted Steamed Mudcrab Legs","1c012:Thornswood-Content.esp":"Garlic Ash Yam Soup","1c013:Thornswood-Content.esp":"Fine Garlic Ash Yam Soup","1c015:Thornswood-Content.esp":"Salted Ash Yam Soup","1c016:Thornswood-Content.esp":"Fine Salted Ash Yam Soup","1c018:Thornswood-Content.esp":"Garlic Cooked Boar Meat","1c019:Thornswood-Content.esp":"Fine Garlic Cooked Boar Meat","1c01b:Thornswood-Content.esp":"Salted Cooked Boar Meat","1c01c:Thornswood-Content.esp":"Fine Salted Cooked Boar Meat","1c01e:Thornswood-Content.esp":"Garlic Salmon Steak","1c01f:Thornswood-Content.esp":"Fine Garlic Salmon Steak","1c021:Thornswood-Content.esp":"Salted Salmon Steak","1c022:Thornswood-Content.esp":"Fine Salted Salmon Steak","1c024:Thornswood-Content.esp":"Garlic Slaughterfish Steak","1c025:Thornswood-Content.esp":"Fine Garlic Slaughterfish Steak","1c027:Thornswood-Content.esp":"Salted Slaughterfish Steak","1c028:Thornswood-Content.esp":"Fine Salted Slaughterfish Steak","1c02a:Thornswood-Content.esp":"Garlic Cooked Beef","1c02b:Thornswood-Content.esp":"Fine Garlic Cooked Beef","1c02d:Thornswood-Content.esp":"Salted Cooked Beef","1c02e:Thornswood-Content.esp":"Fine Salted Cooked Beef","1c030:Thornswood-Content.esp":"Garlic Goat Roast","1c031:Thornswood-Content.esp":"Fine Garlic Goat Roast","1c033:Thornswood-Content.esp":"Salted Goat Roast","1c034:Thornswood-Content.esp":"Fine Salted Goat Roast","1c036:Thornswood-Content.esp":"Garlic Horker Loaf","1c037:Thornswood-Content.esp":"Fine Garlic Horker Loaf","1c039:Thornswood-Content.esp":"Salted Horker Loaf","1c03a:Thornswood-Content.esp":"Fine Salted Horker Loaf","1c03c:Thornswood-Content.esp":"Garlic Horse Haunch","1c03d:Thornswood-Content.esp":"Fine Garlic Horse Haunch","1c03f:Thornswood-Content.esp":"Salted Horse Haunch","1c040:Thornswood-Content.esp":"Fine Salted Horse Haunch","1c042:Thornswood-Content.esp":"Garlic Mammoth Steak","1c043:Thornswood-Content.esp":"Fine Garlic Mammoth Steak","1c045:Thornswood-Content.esp":"Salted Mammoth Steak","1c046:Thornswood-Content.esp":"Fine Salted Mammoth Steak","1c048:Thornswood-Content.esp":"Garlic Venison Chop","1c049:Thornswood-Content.esp":"Fine Garlic Venison Chop","1c04b:Thornswood-Content.esp":"Salted Venison Chop","1c04c:Thornswood-Content.esp":"Fine Salted Venison Chop","1c04e:Thornswood-Content.esp":"Garlic Rabbit Haunch","1c04f:Thornswood-Content.esp":"Fine Garlic Rabbit Haunch","1c051:Thornswood-Content.esp":"Salted Rabbit Haunch","1c052:Thornswood-Content.esp":"Fine Salted Rabbit Haunch","1c054:Thornswood-Content.esp":"Garlic Pheasant Roast","1c055:Thornswood-Content.esp":"Fine Garlic Pheasant Roast","1c057:Thornswood-Content.esp":"Salted Pheasant Roast","1c058:Thornswood-Content.esp":"Fine Salted Pheasant Roast","1c05a:Thornswood-Content.esp":"Garlic Mammoth Cheese Fondue","1c05b:Thornswood-Content.esp":"Fine Garlic Mammoth Cheese Fondue","1c05d:Thornswood-Content.esp":"Salted Mammoth Cheese Fondue","1c05e:Thornswood-Content.esp":"Fine Salted Mammoth Cheese Fondue","1c060:Thornswood-Content.esp":"Garlic Eidar Cheese Fondue","1c061:Thornswood-Content.esp":"Fine Garlic Eidar Cheese Fondue","1c063:Thornswood-Content.esp":"Salted Eidar Cheese Fondue","1c064:Thornswood-Content.esp":"Fine Salted Eidar Cheese Fondue","1c066:Thornswood-Content.esp":"Garlic Ash Hopper Stew","1c067:Thornswood-Content.esp":"Fine Garlic Ash Hopper Stew","1c069:Thornswood-Content.esp":"Salted Ash Hopper Stew","1c06a:Thornswood-Content.esp":"Fine Salted Ash Hopper Stew","1c06c:Thornswood-Content.esp":"Garlic Boar Stew","1c06d:Thornswood-Content.esp":"Fine Garlic Boar Stew","1c06f:Thornswood-Content.esp":"Salted Boar Stew","1c070:Thornswood-Content.esp":"Fine Salted Boar Stew","1c072:Thornswood-Content.esp":"Garlic Mammoth Stew","1c073:Thornswood-Content.esp":"Fine Garlic Mammoth Stew","1c075:Thornswood-Content.esp":"Salted Mammoth Stew","1c076:Thornswood-Content.esp":"Fine Salted Mammoth Stew","1c078:Thornswood-Content.esp":"Garlic Goat Stew","1c079:Thornswood-Content.esp":"Fine Garlic Goat Stew","1c07b:Thornswood-Content.esp":"Salted Goat Stew","1c07c:Thornswood-Content.esp":"Fine Salted Goat Stew","1c07e:Thornswood-Content.esp":"Garlic Cooked Dog","1c07f:Thornswood-Content.esp":"Fine Garlic Cooked Dog","1c081:Thornswood-Content.esp":"Salted Cooked Dog","1c082:Thornswood-Content.esp":"Fine Salted Cooked Dog","1c084:Thornswood-Content.esp":"Garlic Gourd Soup","1c085:Thornswood-Content.esp":"Fine Garlic Gourd Soup","1c087:Thornswood-Content.esp":"Salted Gourd Soup","1c088:Thornswood-Content.esp":"Fine Salted Gourd Soup","1c08a:Thornswood-Content.esp":"Garlic Carrot Soup","1c08b:Thornswood-Content.esp":"Fine Garlic Carrot Soup","1c08d:Thornswood-Content.esp":"Salted Carrot Soup","1c08e:Thornswood-Content.esp":"Fine Salted Carrot Soup","1c090:Thornswood-Content.esp":"Garlic Roasted Yams","1c091:Thornswood-Content.esp":"Fine Garlic Roasted Yams","1c093:Thornswood-Content.esp":"Salted Roasted Yams","1c094:Thornswood-Content.esp":"Fine Salted Roasted Yams","1c096:Thornswood-Content.esp":"Garlic Rabbit Stew","1c097:Thornswood-Content.esp":"Fine Garlic Rabbit Stew","1c099:Thornswood-Content.esp":"Salted Rabbit Stew","1c09a:Thornswood-Content.esp":"Fine Salted Rabbit Stew","1c09c:Thornswood-Content.esp":"Garlic Pheasant Stew","1c09d:Thornswood-Content.esp":"Fine Garlic Pheasant Stew","1c09f:Thornswood-Content.esp":"Salted Pheasant Stew","1c0a0:Thornswood-Content.esp":"Fine Salted Pheasant Stew","1c0a2:Thornswood-Content.esp":"Garlic Mushroom Stew","1c0a3:Thornswood-Content.esp":"Fine Garlic Mushroom Stew","1c0a5:Thornswood-Content.esp":"Salted Mushroom Stew","1c0a6:Thornswood-Content.esp":"Fine Salted Mushroom Stew","1c0a8:Thornswood-Content.esp":"Garlic Wild Mushroom Stew","1c0a9:Thornswood-Content.esp":"Fine Garlic Wild Mushroom Stew","1c0ab:Thornswood-Content.esp":"Salted Wild Mushroom Stew","1c0ac:Thornswood-Content.esp":"Fine Salted Wild Mushroom Stew","1c0ae:Thornswood-Content.esp":"Garlic Glowing Mushroom Stew","1c0af:Thornswood-Content.esp":"Fine Garlic Glowing Mushroom Stew","1c0b1:Thornswood-Content.esp":"Salted Glowing Mushroom Stew","1c0b2:Thornswood-Content.esp":"Fine Salted Glowing Mushroom Stew","1c0b4:Thornswood-Content.esp":"Garlic Roasted Mushrooms","1c0b5:Thornswood-Content.esp":"Fine Garlic Roasted Mushrooms","1c0b7:Thornswood-Content.esp":"Salted Roasted Mushrooms","1c0b8:Thornswood-Content.esp":"Fine Salted Roasted Mushrooms","1c0ba:Thornswood-Content.esp":"Garlic Roasted Wild Mushrooms","1c0bb:Thornswood-Content.esp":"Fine Garlic Roasted Wild Mushrooms","1c0bd:Thornswood-Content.esp":"Salted Roasted Wild Mushrooms","1c0be:Thornswood-Content.esp":"Fine Salted Roasted Wild Mushrooms","1c0c0:Thornswood-Content.esp":"Garlic Roasted Glowing Mushroom","1c0c1:Thornswood-Content.esp":"Fine Garlic Roasted Glowing Mushroom","1c0c3:Thornswood-Content.esp":"Salted Roasted Glowing Mushroom","1c0c4:Thornswood-Content.esp":"Fine Salted Roasted Glowing Mushroom","1c0c6:Thornswood-Content.esp":"Garlic Cooked Skeever","1c0c7:Thornswood-Content.esp":"Fine Garlic Cooked Skeever","1c0c9:Thornswood-Content.esp":"Salted Cooked Skeever","1c0ca:Thornswood-Content.esp":"Fine Salted Cooked Skeever","1c0cc:Thornswood-Content.esp":"Garlic Grilled Chicken Breast","1c0cd:Thornswood-Content.esp":"Fine Garlic Grilled Chicken Breast","1c0cf:Thornswood-Content.esp":"Salted Grilled Chicken Breast","1c0d0:Thornswood-Content.esp":"Fine Salted Grilled Chicken Breast","1c0d2:Thornswood-Content.esp":"Garlic Cabbage and Tomato Soup","1c0d3:Thornswood-Content.esp":"Fine Garlic Cabbage and Tomato Soup","1c0d5:Thornswood-Content.esp":"Salted Cabbage and Tomato Soup","1c0d6:Thornswood-Content.esp":"Fine Salted Cabbage and Tomato Soup","1c0d8:Thornswood-Content.esp":"Garlic Cabbage Soup","1c0d9:Thornswood-Content.esp":"Fine Garlic Cabbage Soup","1c0db:Thornswood-Content.esp":"Salted Cabbage Soup","1c0dc:Thornswood-Content.esp":"Fine Salted Cabbage Soup","1c0de:Thornswood-Content.esp":"Garlic Beef Stew","1c0df:Thornswood-Content.esp":"Fine Garlic Beef Stew","1c0e1:Thornswood-Content.esp":"Salted Beef Stew","1c0e2:Thornswood-Content.esp":"Fine Salted Beef Stew","1c0e4:Thornswood-Content.esp":"Garlic Horker Stew","1c0e5:Thornswood-Content.esp":"Fine Garlic Horker Stew","1c0e7:Thornswood-Content.esp":"Salted Horker Stew","1c0e8:Thornswood-Content.esp":"Fine Salted Horker Stew","1c0ea:Thornswood-Content.esp":"Garlic Cabbage Potato Soup","1c0eb:Thornswood-Content.esp":"Fine Garlic Cabbage Potato Soup","1c0ed:Thornswood-Content.esp":"Salted Cabbage Potato Soup","1c0ee:Thornswood-Content.esp":"Fine Salted Cabbage Potato Soup","1c0f0:Thornswood-Content.esp":"Garlic Tomato Soup","1c0f1:Thornswood-Content.esp":"Fine Garlic Tomato Soup","1c0f3:Thornswood-Content.esp":"Salted Tomato Soup","1c0f4:Thornswood-Content.esp":"Fine Salted Tomato Soup","1c0f6:Thornswood-Content.esp":"Garlic Venison Stew","1c0f7:Thornswood-Content.esp":"Fine Garlic Venison Stew","1c0f9:Thornswood-Content.esp":"Salted Venison Stew","1c0fa:Thornswood-Content.esp":"Fine Salted Venison Stew","1c0fc:Thornswood-Content.esp":"Garlic Vegetable Soup","1c0fd:Thornswood-Content.esp":"Fine Garlic Vegetable Soup","1c0ff:Thornswood-Content.esp":"Salted Vegetable Soup","1c100:Thornswood-Content.esp":"Fine Salted Vegetable Soup","1c102:Thornswood-Content.esp":"Garlic Goat Cheese Fondue","1c103:Thornswood-Content.esp":"Fine Garlic Goat Cheese Fondue","1c105:Thornswood-Content.esp":"Salted Goat Cheese Fondue","1c106:Thornswood-Content.esp":"Fine Salted Goat Cheese Fondue","206e7:Dragonborn.esm":"Ash Yam","3533:HearthFires.esm":"Apple Dumpling","3534:HearthFires.esm":"Jug of Milk","3537:HearthFires.esm":"Potato Bread","3539:HearthFires.esm":"Juniper Berry Crostata","353a:HearthFires.esm":"Jazbay Crostata","353b:HearthFires.esm":"Snowberry Crostata","353c:HearthFires.esm":"Butter","353d:HearthFires.esm":"Potato Soup","353e:HearthFires.esm":"Clam Chowder","353f:HearthFires.esm":"Steamed Mudcrab Legs","3540:HearthFires.esm":"Mudcrab Legs","3541:HearthFires.esm":"Salmon Steak","3bd14:Dragonborn.esm":"Boar Meat","3bd15:Dragonborn.esm":"Ash Hopper Meat","3cd5b:Dragonborn.esm":"Ash Yam Soup","3cf72:Dragonborn.esm":"Cooked Boar Meat","3d125:Dragonborn.esm":"Ash Hopper Leg","60017a:Thornswood-Content.esp":"Garlic Cooked Juvenile Mudcrab","6004b2:Thornswood-Content.esp":"Salted Cooked Carp","60c755:Thornswood-Content.esp":"Fine Salted Cooked Juvenile Mudcrab","61e27e:Thornswood-Content.esp":"Garlic Cooked Tripod Spiderfish","627a4c:Thornswood-Content.esp":"Fine Salted Cooked Arctic Char","635889:Thornswood-Content.esp":"Fine Garlic Cooked Juvenile Mudcrab","643c84:Thornswood-Content.esp":"Salted Cooked Cod","64b2e:Skyrim.esm":"Red Apple","64b2f:Skyrim.esm":"Green Apple","64b30:Skyrim.esm":"Boiled Creme Treat","64b38:Skyrim.esm":"Honey Nut Treat","64b3a:Skyrim.esm":"Baked Potatoes","64b3b:Skyrim.esm":"Salmon Steak","64b3c:Skyrim.esm":"Slaughterfish Steak","64b3d:Skyrim.esm":"Sweet Roll","64b3e:Skyrim.esm":"Grilled Leeks","64b3f:Skyrim.esm":"Cabbage","64b40:Skyrim.esm":"Carrot","64b41:Skyrim.esm":"Potato","64b42:Skyrim.esm":"Tomato","64b43:Skyrim.esm":"Apple Pie","64cd2d:Thornswood-Content.esp":"Fine Salted Cooked Catfish","6502ca:Thornswood-Content.esp":"Fine Cooked Direfish","65c97:Skyrim.esm":"Bread Loaf","65c98:Skyrim.esm":"Bread","65c99:Skyrim.esm":"Raw Beef","65c9a:Skyrim.esm":"Goat Meat","65c9b:Skyrim.esm":"Horker Meat","65c9c:Skyrim.esm":"Horse Meat","65c9d:Skyrim.esm":"Pheasant Breast","65c9e:Skyrim.esm":"Raw Rabbit Leg","65c9f:Skyrim.esm":"Salmon Meat","668f46:Thornswood-Content.esp":"Garlic Cooked Direfish","669a2:Skyrim.esm":"Venison","669a4:Skyrim.esm":"Mammoth Snout","669a5:Skyrim.esm":"Leek","66ae4c:Thornswood-Content.esp":"Garlic Cooked Carp","67fc43:Thornswood-Content.esp":"Fine Garlic Cooked Catfish","682b4f:Thornswood-Content.esp":"Fine Cooked Pearlfish","6b50c9:Thornswood-Content.esp":"Garlic Cooked Goldfish","6bad0a:Thornswood-Content.esp":"Fine Salted Cooked Cod","6ce37d:Thornswood-Content.esp":"Fine Cooked Brook Bass","6e6a61:Thornswood-Content.esp":"Fine Salted Cooked Angler","70704b:Thornswood-Content.esp":"Fine Garlic Cooked Cod","721e8:Skyrim.esm":"Cooked Beef","7224c:Skyrim.esm":"Goat Roast","7224e:Skyrim.esm":"Horker Loaf","722b0:Skyrim.esm":"Horse Haunch","722bb:Skyrim.esm":"Mammoth Steak","722bd:Skyrim.esm":"Venison Chop","722c2:Skyrim.esm":"Rabbit Haunch","722c7:Skyrim.esm":"Pheasant Roast","7310bd:Thornswood-Content.esp":"Salted Cooked Angelfish","732e68:Thornswood-Content.esp":"Garlic Salmon Steak","76fb12:Thornswood-Content.esp":"Garlic Cooked Pearlfish","7be8fd:Thornswood-Content.esp":"Salted Cooked Arctic Char","7c95cd:Thornswood-Content.esp":"Fine Salted Cooked Carp","7e13c5:Thornswood-Content.esp":"Garlic Cooked Arctic Char","7e9272:Thornswood-Content.esp":"Fine Cooked Glassfish","7ec2bc:Thornswood-Content.esp":"Fine Cooked Arctic Char","80d:Gourmet.esp":"Juniper Berry Dumpling","810:Gourmet.esp":"Mammoth Cheese Fondue","814d4e:Thornswood-Content.esp":"Fine Garlic Cooked Brook Bass","815:Gourmet.esp":"Eidar Cheese Fondue","816:Gourmet.esp":"Ash Hopper Stew","817:Gourmet.esp":"Boar Stew","818:Gourmet.esp":"Mammoth Stew","81c:Gourmet.esp":"Goat Stew","827341:Thornswood-Content.esp":"Fine Salted Cooked Spadefish","851332:Thornswood-Content.esp":"Fine Salted Cooked Tripod Spiderfish","87a:ccBGSSSE001-Fish.esm":"Cooked Cod","87b:ccBGSSSE001-Fish.esm":"Cooked Pearlfish","87c:ccBGSSSE001-Fish.esm":"Cooked Brook Bass","87e:ccBGSSSE001-Fish.esm":"Cooked Carp","87f:ccBGSSSE001-Fish.esm":"Cooked Catfish","880:ccBGSSSE001-Fish.esm":"Cooked Direfish","881:ccBGSSSE001-Fish.esm":"Cooked Angelfish","883:ccBGSSSE001-Fish.esm":"Cooked Goldfish","886:ccBGSSSE001-Fish.esm":"Cooked Spadefish","887:ccBGSSSE001-Fish.esm":"Cooked Tripod Spiderfish","88985a:Thornswood-Content.esp":"Fine Cooked Catfish","88d:ccBGSSSE001-Fish.esm":"Cooked Arctic Char","88f:ccBGSSSE001-Fish.esm":"Cooked Glassfish","890:ccBGSSSE001-Fish.esm":"Angler","896:ccBGSSSE001-Fish.esm":"Direfish","897:ccBGSSSE001-Fish.esm":"Catfish","898:ccBGSSSE001-Fish.esm":"Carp","89a:ccBGSSSE001-Fish.esm":"Cooked Juvenile Mudcrab","89b:ccBGSSSE001-Fish.esm":"Salmon","89c:ccBGSSSE001-Fish.esm":"Brook Bass","89e:ccBGSSSE001-Fish.esm":"Tripod Spiderfish","8a173d:Thornswood-Content.esp":"Garlic Cooked Angler","8a2:ccBGSSSE001-Fish.esm":"Cod","8a4:ccBGSSSE001-Fish.esm":"Arctic Char","8a5:ccBGSSSE001-Fish.esm":"Cooked Angler","8aa:Gourmet.esp":"Cooked Dog","8ac:Gourmet.esp":"Skeever Meat","8ae:Gourmet.esp":"Slaughterfish Meat","8b1:Gourmet.esp":"Gourd Soup","8b3:Gourmet.esp":"Carrot Soup","8b5fec:Thornswood-Content.esp":"Salted Cooked Pearlfish","8bb6cc:Thornswood-Content.esp":"Fine Garlic Cooked Angler","8d5d84:Thornswood-Content.esp":"Fine Cooked Spadefish","8e2:Gourmet.esp":"Roasted Carrots","8e4:Gourmet.esp":"Roasted Yams","8e4f5e:Thornswood-Content.esp":"Fine Garlic Cooked Arctic Char","8e9a03:Thornswood-Content.esp":"Fine Salmon Steak","8ea:Gourmet.esp":"Rabbit Stew","8eb:Gourmet.esp":"Pheasant Stew","8f5:Gourmet.esp":"Mushroom Stew","8f66f9:Thornswood-Content.esp":"Fine Garlic Cooked Carp","8f6:Gourmet.esp":"Wild Mushroom Stew","8f7:Gourmet.esp":"Glowing Mushroom Stew","901:Gourmet.esp":"Roasted Mushrooms","902:Gourmet.esp":"Roasted Wild Mushrooms","903:Gourmet.esp":"Roasted Glowing Mushroom","917f39:Thornswood-Content.esp":"Fine Cooked Cod","925f8a:Thornswood-Content.esp":"Fine Garlic Cooked Goldfish","93e786:Thornswood-Content.esp":"Fine Garlic Cooked Glassfish","943b79:Thornswood-Content.esp":"Salted Cooked Direfish","962f47:Thornswood-Content.esp":"Fine Garlic Cooked Direfish","9644dd:Thornswood-Content.esp":"Fine Cooked Carp","968f7d:Thornswood-Content.esp":"Garlic Cooked Spadefish","981:Gourmet.esp":"Jelly Dumpling","9db:HearthFires.esm":"Braided Bread","9dc:HearthFires.esm":"Garlic Bread","9df:Gourmet.esp":"Hot Goat Stew","9e0:Gourmet.esp":"Hot Mammoth Stew","9e1:Gourmet.esp":"Hot Pheasant Stew","9e2:Gourmet.esp":"Hot Rabbit Stew","9e3:Gourmet.esp":"Hot Mushroom Stew","9e4:Gourmet.esp":"Hot Wild Mushroom Stew","9e5:Gourmet.esp":"Hot Glowing Mushroom Stew","9e6:Gourmet.esp":"Hot Ash Hopper Stew","9fc1ae:Thornswood-Content.esp":"Fine Cooked Goldfish","a210ff:Thornswood-Content.esp":"Salted Cooked Glassfish","a53956:Thornswood-Content.esp":"Fine Garlic Cooked Spadefish","a9ccd9:Thornswood-Content.esp":"Salted Cooked Juvenile Mudcrab","ac18ea:Thornswood-Content.esp":"Salted Cooked Goldfish","af4f27:Thornswood-Content.esp":"Fine Cooked Tripod Spiderfish","b07e8f:Thornswood-Content.esp":"Salted Salmon Steak","b3b816:Thornswood-Content.esp":"Garlic Cooked Angelfish","b5247c:Thornswood-Content.esp":"Garlic Cooked Catfish","b71910:Thornswood-Content.esp":"Fine Salted Cooked Goldfish","bc701a:Thornswood-Content.esp":"Salted Cooked Angler","bd8d5c:Thornswood-Content.esp":"Fine Cooked Angelfish","be42e5:Thornswood-Content.esp":"Fine Cooked Juvenile Mudcrab","bed346:Thornswood-Content.esp":"Fine Garlic Cooked Pearlfish","bfdcfc:Thornswood-Content.esp":"Garlic Cooked Brook Bass","c0861c:Thornswood-Content.esp":"Fine Salted Cooked Direfish","c21ded:Thornswood-Content.esp":"Fine Salted Cooked Pearlfish","c2637a:Thornswood-Content.esp":"Fine Salted Cooked Brook Bass","c2a0b3:Thornswood-Content.esp":"Fine Garlic Salmon Steak","c5f6bc:Thornswood-Content.esp":"Garlic Cooked Glassfish","c7004d:Thornswood-Content.esp":"Fine Cooked Angler","c8b4b0:Thornswood-Content.esp":"Garlic Cooked Cod","c92fda:Thornswood-Content.esp":"Salted Cooked Spadefish","c975fb:Thornswood-Content.esp":"Salted Cooked Catfish","cd614:Skyrim.esm":"Homecooked Meal","cf3400:Thornswood-Content.esp":"Fine Salted Cooked Glassfish","d28245:Thornswood-Content.esp":"Fine Garlic Cooked Angelfish","d6eeb1:Thornswood-Content.esp":"Fine Garlic Cooked Tripod Spiderfish","d8da51:Thornswood-Content.esp":"Salted Cooked Brook Bass","d98073:Thornswood-Content.esp":"Fine Salted Salmon Steak","da07b8:Thornswood-Content.esp":"Fine Salted Cooked Angelfish","da62b5:Thornswood-Content.esp":"Salted Cooked Tripod Spiderfish","e8448:Skyrim.esm":"Cooked Skeever","e8947:Skyrim.esm":"Grilled Chicken Breast","eba01:Skyrim.esm":"Cabbage and Tomato Soup","eba02:Skyrim.esm":"Cabbage Soup","eba03:Skyrim.esm":"Clam Meat","edb2e:Skyrim.esm":"Dog Meat","f2011:Skyrim.esm":"Chicken Breast","f4314:Skyrim.esm":"Beef Stew","f4315:Skyrim.esm":"Horker Stew","f431b:Skyrim.esm":"Cabbage Potato Soup","f431c:Skyrim.esm":"Tomato Soup","f431d:Skyrim.esm":"Venison Stew","f431e:Skyrim.esm":"Vegetable Soup","f4320:Skyrim.esm":"Goat Cheese Fondue"}}};
const COOKED_DISHES = {
  "3cd5b:Dragonborn.esm": 118784,
  "3cf72:Dragonborn.esm": 118785,
  "80d:Gourmet.esp": 118786,
  "810:Gourmet.esp": 118787,
  "815:Gourmet.esp": 118788,
  "816:Gourmet.esp": 118789,
  "817:Gourmet.esp": 118790,
  "818:Gourmet.esp": 118791,
  "81c:Gourmet.esp": 118792,
  "8aa:Gourmet.esp": 118793,
  "8b1:Gourmet.esp": 118794,
  "8b3:Gourmet.esp": 118795,
  "8e2:Gourmet.esp": 118796,
  "8e4:Gourmet.esp": 118797,
  "8ea:Gourmet.esp": 118798,
  "8eb:Gourmet.esp": 118799,
  "8f5:Gourmet.esp": 118800,
  "8f6:Gourmet.esp": 118801,
  "8f7:Gourmet.esp": 118802,
  "901:Gourmet.esp": 118803,
  "902:Gourmet.esp": 118804,
  "903:Gourmet.esp": 118805,
  "981:Gourmet.esp": 118806,
  "9db:HearthFires.esm": 118807,
  "9dc:HearthFires.esm": 118808,
  "3533:HearthFires.esm": 118809,
  "3537:HearthFires.esm": 118810,
  "3539:HearthFires.esm": 118811,
  "353a:HearthFires.esm": 118812,
  "353b:HearthFires.esm": 118813,
  "353d:HearthFires.esm": 118814,
  "353e:HearthFires.esm": 118815,
  "353f:HearthFires.esm": 118816,
  "117ff:HearthFires.esm": 118817,
  "11801:HearthFires.esm": 118818,
  "64b30:Skyrim.esm": 118819,
  "64b38:Skyrim.esm": 118820,
  "64b3a:Skyrim.esm": 118821,
  "64b3b:Skyrim.esm": 118822,
  "64b3c:Skyrim.esm": 118823,
  "64b3d:Skyrim.esm": 118824,
  "64b3e:Skyrim.esm": 118825,
  "64b43:Skyrim.esm": 118826,
  "65c97:Skyrim.esm": 118827,
  "721e8:Skyrim.esm": 118828,
  "7224c:Skyrim.esm": 118829,
  "7224e:Skyrim.esm": 118830,
  "722b0:Skyrim.esm": 118831,
  "722bb:Skyrim.esm": 118832,
  "722bd:Skyrim.esm": 118833,
  "722c2:Skyrim.esm": 118834,
  "722c7:Skyrim.esm": 118835,
  "e8448:Skyrim.esm": 118836,
  "e8947:Skyrim.esm": 118837,
  "eba01:Skyrim.esm": 118838,
  "eba02:Skyrim.esm": 118839,
  "f4314:Skyrim.esm": 118840,
  "f4315:Skyrim.esm": 118841,
  "f431b:Skyrim.esm": 118842,
  "f431c:Skyrim.esm": 118843,
  "f431d:Skyrim.esm": 118844,
  "f431e:Skyrim.esm": 118845,
  "f4320:Skyrim.esm": 118846,
  "1a010:Thornswood-Content.esp": 118847,
  "1a011:Thornswood-Content.esp": 118848,
  "1a012:Thornswood-Content.esp": 118849,
  "1a013:Thornswood-Content.esp": 118850,
  "1c000:Thornswood-Content.esp": 118851,
  "1c003:Thornswood-Content.esp": 118852,
  "1c006:Thornswood-Content.esp": 118853,
  "1c009:Thornswood-Content.esp": 118854,
  "1c00c:Thornswood-Content.esp": 118855,
  "1c00f:Thornswood-Content.esp": 118856,
  "1c012:Thornswood-Content.esp": 118857,
  "1c015:Thornswood-Content.esp": 118858,
  "1c018:Thornswood-Content.esp": 118859,
  "1c01b:Thornswood-Content.esp": 118860,
  "1c01e:Thornswood-Content.esp": 118861,
  "1c021:Thornswood-Content.esp": 118862,
  "1c024:Thornswood-Content.esp": 118863,
  "1c027:Thornswood-Content.esp": 118864,
  "1c02a:Thornswood-Content.esp": 118865,
  "1c02d:Thornswood-Content.esp": 118866,
  "1c030:Thornswood-Content.esp": 118867,
  "1c033:Thornswood-Content.esp": 118868,
  "1c036:Thornswood-Content.esp": 118869,
  "1c039:Thornswood-Content.esp": 118870,
  "1c03c:Thornswood-Content.esp": 118871,
  "1c03f:Thornswood-Content.esp": 118872,
  "1c042:Thornswood-Content.esp": 118873,
  "1c045:Thornswood-Content.esp": 118874,
  "1c048:Thornswood-Content.esp": 118875,
  "1c04b:Thornswood-Content.esp": 118876,
  "1c04e:Thornswood-Content.esp": 118877,
  "1c051:Thornswood-Content.esp": 118878,
  "1c054:Thornswood-Content.esp": 118879,
  "1c057:Thornswood-Content.esp": 118880,
  "1c05a:Thornswood-Content.esp": 118881,
  "1c05d:Thornswood-Content.esp": 118882,
  "1c060:Thornswood-Content.esp": 118883,
  "1c063:Thornswood-Content.esp": 118884,
  "1c066:Thornswood-Content.esp": 118885,
  "1c069:Thornswood-Content.esp": 118886,
  "1c06c:Thornswood-Content.esp": 118887,
  "1c06f:Thornswood-Content.esp": 118888,
  "1c072:Thornswood-Content.esp": 118889,
  "1c075:Thornswood-Content.esp": 118890,
  "1c078:Thornswood-Content.esp": 118891,
  "1c07b:Thornswood-Content.esp": 118892,
  "1c07e:Thornswood-Content.esp": 118893,
  "1c081:Thornswood-Content.esp": 118894,
  "1c084:Thornswood-Content.esp": 118895,
  "1c087:Thornswood-Content.esp": 118896,
  "1c08a:Thornswood-Content.esp": 118897,
  "1c08d:Thornswood-Content.esp": 118898,
  "1c090:Thornswood-Content.esp": 118899,
  "1c093:Thornswood-Content.esp": 118900,
  "1c096:Thornswood-Content.esp": 118901,
  "1c099:Thornswood-Content.esp": 118902,
  "1c09c:Thornswood-Content.esp": 118903,
  "1c09f:Thornswood-Content.esp": 118904,
  "1c0a2:Thornswood-Content.esp": 118905,
  "1c0a5:Thornswood-Content.esp": 118906,
  "1c0a8:Thornswood-Content.esp": 118907,
  "1c0ab:Thornswood-Content.esp": 118908,
  "1c0ae:Thornswood-Content.esp": 118909,
  "1c0b1:Thornswood-Content.esp": 118910,
  "1c0b4:Thornswood-Content.esp": 118911,
  "1c0b7:Thornswood-Content.esp": 118912,
  "1c0ba:Thornswood-Content.esp": 118913,
  "1c0bd:Thornswood-Content.esp": 118914,
  "1c0c0:Thornswood-Content.esp": 118915,
  "1c0c3:Thornswood-Content.esp": 118916,
  "1c0c6:Thornswood-Content.esp": 118917,
  "1c0c9:Thornswood-Content.esp": 118918,
  "1c0cc:Thornswood-Content.esp": 118919,
  "1c0cf:Thornswood-Content.esp": 118920,
  "1c0d2:Thornswood-Content.esp": 118921,
  "1c0d5:Thornswood-Content.esp": 118922,
  "1c0d8:Thornswood-Content.esp": 118923,
  "1c0db:Thornswood-Content.esp": 118924,
  "1c0de:Thornswood-Content.esp": 118925,
  "1c0e1:Thornswood-Content.esp": 118926,
  "1c0e4:Thornswood-Content.esp": 118927,
  "1c0e7:Thornswood-Content.esp": 118928,
  "1c0ea:Thornswood-Content.esp": 118929,
  "1c0ed:Thornswood-Content.esp": 118930,
  "1c0f0:Thornswood-Content.esp": 118931,
  "1c0f3:Thornswood-Content.esp": 118932,
  "1c0f6:Thornswood-Content.esp": 118933,
  "1c0f9:Thornswood-Content.esp": 118934,
  "1c0fc:Thornswood-Content.esp": 118935,
  "1c0ff:Thornswood-Content.esp": 118936,
  "1c102:Thornswood-Content.esp": 118937,
  "1c105:Thornswood-Content.esp": 118938,
  "8a5:ccBGSSSE001-Fish.esm": 13493377,
  "8a173d:Thornswood-Content.esp": 8594042,
  "bc701a:Thornswood-Content.esp": 7151087,
  "87a:ccBGSSSE001-Fish.esm": 13722819,
  "c8b4b0:Thornswood-Content.esp": 6659464,
  "643c84:Thornswood-Content.esp": 10542085,
  "883:ccBGSSSE001-Fish.esm": 12390723,
  "6b50c9:Thornswood-Content.esp": 10523431,
  "ac18ea:Thornswood-Content.esp": 6486398,
  "88f:ccBGSSSE001-Fish.esm": 13441320,
  "c5f6bc:Thornswood-Content.esp": 9751209,
  "a210ff:Thornswood-Content.esp": 7943593,
  "88d:ccBGSSSE001-Fish.esm": 12551204,
  "7e13c5:Thornswood-Content.esp": 9629156,
  "7be8fd:Thornswood-Content.esp": 7174828,
  "87b:ccBGSSSE001-Fish.esm": 12949659,
  "76fb12:Thornswood-Content.esp": 13986390,
  "8b5fec:Thornswood-Content.esp": 12476918,
  "89a:ccBGSSSE001-Fish.esm": 10847518,
  "60017a:Thornswood-Content.esp": 11830726,
  "a9ccd9:Thornswood-Content.esp": 13034435,
  "886:ccBGSSSE001-Fish.esm": 10270421,
  "968f7d:Thornswood-Content.esp": 13258451,
  "c92fda:Thornswood-Content.esp": 10907903,
  "881:ccBGSSSE001-Fish.esm": 13237356,
  "b3b816:Thornswood-Content.esp": 11670566,
  "7310bd:Thornswood-Content.esp": 12447151,
  "87c:ccBGSSSE001-Fish.esm": 11984786,
  "bfdcfc:Thornswood-Content.esp": 13695467,
  "d8da51:Thornswood-Content.esp": 10842617,
  "87e:ccBGSSSE001-Fish.esm": 11137383,
  "66ae4c:Thornswood-Content.esp": 14204092,
  "6004b2:Thornswood-Content.esp": 9753886,
  "887:ccBGSSSE001-Fish.esm": 7250443,
  "61e27e:Thornswood-Content.esp": 11603633,
  "da62b5:Thornswood-Content.esp": 11314877,
  "880:ccBGSSSE001-Fish.esm": 12680031,
  "668f46:Thornswood-Content.esp": 11927600,
  "943b79:Thornswood-Content.esp": 10692674,
  "87f:ccBGSSSE001-Fish.esm": 9828623,
  "b5247c:Thornswood-Content.esp": 13629668,
  "c975fb:Thornswood-Content.esp": 11745406,
  "3541:HearthFires.esm": 6496293,
  "732e68:Thornswood-Content.esp": 7198128,
  "b07e8f:Thornswood-Content.esp": 10164805
};
const RACES = table('RACES');

const PREFER_SLOT = 'temple';
const FALLBACK_DESTINATION = 'whiterun';

const WORLDSPACES = new Set(DATA.worldspaces);

