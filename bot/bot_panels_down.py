"""
Takes down the hold office panel and the faction panels.

Part of the bot: bot_ready.py calls it once a server is ready.

Patrick, 21 Dec 2026: people join and leave a faction in the game only, and a
hold's Court, Steward and Guards are named in the game, by the Jarl or by
staff; the bot sets the roles. So the buttons that did it here are gone from
the bot, and this takes down the posts they were on: the office panel in
#choose-your-hold and each faction's in its #<faction>-seats, with the note
left in #seats. Deleted from the bot in the release after the one that runs
it.
"""
import traceback

from bot_core import by_name, client, log
from bot_holds import HOLD_CHANNEL, _hold_ids
from bot_tickets import FACTION_SHORT, faction_names


PANELS = ('thornswood:office:', 'thornswood:faction:')
MOVED = '**Faction panels have moved**'


def panel_channels(guild):
    names = [HOLD_CHANNEL, ['seats']] + [
        [FACTION_SHORT.get(f, f).lower().replace(' ', '-') + '-seats'] for f in faction_names()]
    return [ch for ch in (by_name(guild, n) for n in names) if ch is not None]


def is_old_panel(msg):
    """The bot's own post with an office or faction button on it, or its note in #seats."""
    return msg.author.id == client.user.id and (
        any(i.startswith(PANELS) for i in _hold_ids(msg)) or
        (msg.content or '').startswith(MOVED))


async def take_down_role_panels(guild):
    for ch in panel_channels(guild):
        try:
            for m in [m async for m in ch.history(limit=30) if is_old_panel(m)]:
                await m.delete()
                log('took down the role panel in #%s' % ch.name)
        except Exception:
            log('could not take the role panel down in #%s:\n' % ch.name + traceback.format_exc())
