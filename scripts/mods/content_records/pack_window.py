"""The window on a body (#10249, Patrick, 24 December 2026: any body at all
opens in the normal Skyrim menu). Skyrim's window opens on a container, and
what a body in a dungeon holds is the server's record, not the gear it is
wearing. So the server stands one of these beside each body and opens it for
whoever presses the body (game/gamemode/pack-window.ts, which names it by its
form id).

Nobody may see it or press it themselves, so it wears Skyrim's own model with
nothing in it and has no size. It holds nothing of its own and nothing
refills it."""

NOTHING_TO_SEE = 'Effects\\FXEmptyObject.nif'


def records(c):
    edid = 'ThornswoodPackWindow'
    return [c.container(c.own_id(edid), edid, (0, 0, 0, 0, 0, 0), 'Body', NOTHING_TO_SEE)]
