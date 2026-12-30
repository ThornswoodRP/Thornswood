"""
Deletion requests, taken out of the bot's records as it starts (#2758).

Part of the bot: bot.py loads it (#5357).
"""
import json
import os
import re

from bot_base import DATA_DIR
from bot_core import _state_write, log
from bot_joins import _joins_read, _joins_write, queue_legacy_welcomes
from bot_rules_gate import CARRIED, read_carried, reset_rules_reactions
from bot_tickets import _open_tickets, _open_tickets_write


# A deletion request, taken out of the bot's own records as it starts (#2758).
# Patrick, 18 Oct 2026, after the first real deletion on his own account: "it
# should not restart everytime we want to delete a person it should just fully
# apply the rest upon a server restart". scripts\vps\Delete-Person.ps1 stops
# nothing: it writes the request into deletion-requests.json in the bot's data
# folder,
#
#     {"people": [{"discordId": "111111111111111111", "profiles": [5001]}]}
#
# and this takes it out before the bot connects, so no click can write one of
# these files back while it goes: their join number (the last number given out
# stays in joins.json, so nobody is handed theirs again), their open ticket,
# and their place in rules-carried.json, the reactions carried over when the
# rules message was sent again (#10998): left there, the bot kept their id and
# gave them Member again if they came back, with a fresh record that they had
# accepted the rules, though their answer was deleted.
# A file that is there and will not parse, or a write that does not take,
# leaves the request for the next start, and is said; running it again finds
# what is already gone gone. The log says counts and never an id.
DELETION_REQUESTS = os.path.join(DATA_DIR, 'deletion-requests.json')


def apply_deletion_requests():
    """Takes every request in deletion-requests.json out of joins.json,
       open-tickets.json and rules-carried.json, then deletes it. Returns the line it logged, or
       None when there was no request."""
    def said(m):
        line = 'deletion requests: ' + m
        log(line)
        return line
    try:
        with open(DELETION_REQUESTS, encoding='utf-8-sig') as f:
            req = json.load(f)
        people = req.get('people') if isinstance(req, dict) else None
        ids = [str(p.get('discordId')) for p in people] if isinstance(people, list) and all(isinstance(p, dict) for p in people) else None
    except FileNotFoundError:
        reset_rules_reactions(())
        return None
    except (OSError, ValueError) as e:
        reset_rules_reactions(None)
        return said('the request could not be read (%s), so nothing was removed and it is left as it is' % type(e).__name__)
    if not ids or not all(re.fullmatch(r'[1-9][0-9]{16,19}', i) for i in ids):
        reset_rules_reactions(None)
        return said('the request is not a list of deletion requests, so nothing was removed and it is left as it is')
    # on_ready still runs if any of the reads or writes below fails.
    reset_rules_reactions(ids)
    try:
        joins = _joins_read()
        tickets = _open_tickets()
        carried = read_carried()
        if carried is None:
            raise ValueError('rules-carried.json will not read')
    except (OSError, ValueError) as e:
        return said('the records could not be read (%s), so nothing was removed and the request waits for the next start' % type(e).__name__)
    numbers = marks = 0
    for g in joins.values():
        members = g.get('members') if isinstance(g, dict) else None
        if isinstance(members, dict):
            for i in ids:
                if i in members:
                    del members[i]
                    numbers += 1
        # And when they left (#2353), which is about them as much as the number.
        left = g.get('left') if isinstance(g, dict) else None
        if isinstance(left, dict):
            for i in ids:
                if i in left:
                    del left[i]
                    marks += 1
    gone = [k for k in tickets if k.split(':')[-1] in ids]
    for k in gone:
        del tickets[k]
    reactions = 0
    for guild, kept in carried.items():
        left = [i for i in kept if i not in ids]
        reactions += len(kept) - len(left)
        carried[guild] = left
    try:
        if numbers or marks:
            _joins_write(joins)
        if gone:
            _open_tickets_write(tickets)
        if reactions:
            _state_write(CARRIED, carried)
        queue_legacy_welcomes(ids)
    except (OSError, ValueError) as e:
        return said('a record could not be written (%s), so the request waits for the next start' % type(e).__name__)
    what = '%d person(s): join numbers %d, open tickets %d, carried reactions %d' % (
        len(ids), numbers, len(gone), reactions)
    try:
        os.remove(DELETION_REQUESTS)
    except OSError as e:
        return said(what + '; the request could not be deleted (%s), so it runs again at the next start' % type(e).__name__)
    return said(what + '; done, and the request is gone')
