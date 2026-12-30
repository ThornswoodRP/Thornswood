"""The ledger the deserters of White River Watch stole from the Army (#9578).
Their lieutenant carries it in tier 3 (game/data/dungeon-people.json, loot),
and the Whiterun Smith pays more for the work there when it is brought back
(game/gamemode/custom-quests.ts, The broken oath). It is the Guild Ledger's
book, worth nothing to a trader.
"""

EDID = 'ThornswoodDeserterLedger'


def records(c):
    guild = c.quest_content()['items'][1]
    return [c.misc(c.own_id(EDID), EDID, "Deserters' Ledger", guild['model'], guild['bounds'], 0, 1.0, kws=())]
