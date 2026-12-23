"""The Wardweaver's soul gems (#4673). Patrick, 26 October 2026, A on the
report page (#3132, #5038): the Wardweaver makes soul gems, a size up by rank,
at the arcane enchanter.

Nobody made the lesser, common, greater, grand or black soul gem, so the seven
Tribunal robe and mantle rows that ask for a common gem could not be made.
Skyrim's arcane enchanter cannot show a recipe at all: its workbench type
(WBDT 03) opens the enchanting menu, which works from what is learned and lists
no COBJ. So, the way the Physicker's lab stands beside Skyrim's own,
ThornswoodCraftingSoulGemWorkbench is a create-object bench, WBDT 01 and the
enchanting skill (0x17), wearing Skyrim's arcane enchanter
(CraftingEnchantingWorkbench, FURN 0xBAD0D: its mesh, bounds, marker and the
isEnchanting working animation, read out of Skyrim.esm on 7 Dec 2026), carrying
the keyword ThornswoodCraftingSoulGem. scripts/dev/Build-StationSites.py stands
one beside the court wizard's arcane enchanter in each of the nine hold
capitals (the 'gem' kind).

    ThornswoodRecipeSoulGemLesser    2 petty soul gems into a lesser. Novice.
    ThornswoodRecipeSoulGemCommon    2 lesser into a common. Advanced.
    ThornswoodRecipeSoulGemGreater   2 common into a greater. Expert.
    ThornswoodRecipeSoulGemGrand     2 greater into a grand. Master.
    ThornswoodRecipeSoulGemBlack     2 grand into a black. Master.
    ThornswoodRecipeSoulGemBlackFilled  1 black into a filled black. Master.

The filled black soul gem (#9760). The recipes put back in the book on 20 Dec
ask for Skyrim's filled black soul gem (SoulGemBlackFilled, 0x2E504), and
nothing made it. Soul Trap does not make it either: a gem the game fills keeps
its empty record and carries the soul on the entry, and a recipe asks for the
record. So a master Wardweaver fills one empty black gem into the filled one
here, the soul a step that costs the black gem's own chain of thirty-two petty
gems; nothing more is asked, so no new missing input comes with it.

Each makes Skyrim's own empty gem. The petty gem at the bottom is the one the
Enchanter's Blackreach geode work gives (game/data/merchant-scarce-geodes.json),
which is the geode the decision names; the dungeons pay every size as before.
The bench's keyword gives every row to Enchanter/Wardweaver (BENCH_OWNER in
scripts/dev/Build-RecipeTable.ps1), and records/recipe-owners.json names each
rank. Two of the size below is this change's pick of "several", worth at least
the gem it makes; the numbers are one table, RECIPES.
"""

KEYWORD = 'ThornswoodCraftingSoulGem'
BENCH = 'ThornswoodCraftingSoulGemWorkbench'
MODEL = 'Furniture\\EnchantingWorkbench.nif'
BOUNDS = (-88, -10, -34, 88, 160, 166)
FULL = 'Soul Gem Bench'
ENCHANTING_SKILL = 0x17          # WBDT's skill: Enchanting, as the arcane enchanter's 03 17
IS_ENCHANTING = 0x0006E2A3       # isEnchanting, the arcane enchanter's working animation

# Skyrim.esm's empty soul gems (SLGM), smallest first.
PETTY = 0x0002E4E2
LESSER = 0x0002E4E4
COMMON = 0x0002E4E6
GREATER = 0x0002E4F4
GRAND = 0x0002E4FC
BLACK = 0x0002E500
# The black soul gem that already holds a soul (SoulGemBlackFilled): the gem the
# top armour and weapon recipes of the restored book ask for (#9760).
BLACK_FILLED = 0x0002E504

# Each recipe: its editor id, the gem it makes, and the gem below it, how many
# of which make it. The ranks are in records/recipe-owners.json.
RECIPES = (
    ('ThornswoodRecipeSoulGemLesser', LESSER, PETTY, 2),
    ('ThornswoodRecipeSoulGemCommon', COMMON, LESSER, 2),
    ('ThornswoodRecipeSoulGemGreater', GREATER, COMMON, 2),
    ('ThornswoodRecipeSoulGemGrand', GRAND, GREATER, 2),
    ('ThornswoodRecipeSoulGemBlack', BLACK, GRAND, 2),
    # A master Wardweaver puts a soul in an empty black gem (#9760).
    ('ThornswoodRecipeSoulGemBlackFilled', BLACK_FILLED, BLACK, 1),
)

STATIONS = {BENCH: 'soul gem benches'}


def records(c):
    keyword = c.own_id(KEYWORD)
    out = [
        c.kywd(keyword, KEYWORD),
        c.bench(c.own_id(BENCH), BENCH, BOUNDS, FULL, MODEL,
                (c.FURNITURE_FORCE_3RD, c.FURNITURE_SPECIAL, IS_ENCHANTING, keyword, c.RACE_TO_SCALE),
                skill=ENCHANTING_SKILL),
    ]
    for edid, gem, smaller, count in RECIPES:
        out.append(c.cobj(c.own_id(edid), edid, [(smaller, count)], gem, keyword))
    return out
