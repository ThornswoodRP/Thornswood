"""
What staff do in the world, said in the staff channel.

Part of the bot: bot.py loads it (#5357).
"""
import asyncio
import json
import os
import traceback

from bot_core import DATA_DIR, TROUBLE_FILE, _int_env, _state_write, as_typed, client, log
from bot_offices import office_text
from bot_reports import (copy_key, copy_state, copies_looked, forget_copies, forget_old_copies,
    copy_notice, look_for_old_copies, old_copy_key, reconcile_copies, report_say, send_copy, source_key)

MODERATION_POSTS = os.path.join(DATA_DIR, 'moderation-posts.json')
# Which logs have had their copies from before #6803 looked for (#4308).
MODERATION_LOOKED = os.path.join(DATA_DIR, 'moderation-copies-looked.json')


# What a moderator did in the game (#412): /kick, /freeze, /silence, /warn and
# the rest. The gamemode appends one JSON line per action to
# for-bot\moderation.log beside each game server, on this same box, and this
# says each new line once in the staff channel, so the record is outside the
# game and in front of the rest of staff. A file rather than a request, for the
# same reason as watch_trouble: no new secret, port or ticket.
#
# for-bot, not private (#2321): private is SYSTEM's and Administrators' alone,
# and a rule on one file in it could only be given once the gamemode had made
# the file, long after the install that gives it. Install-Bot.ps1 gives the
# bot's account read on the for-bot folder, which a file made later takes.
MODERATION_LOGS = [
    ('live', os.environ.get('MODERATION_LOG',
                            r'C:\Thornswood-Server\for-bot\moderation.log')),
    ('dev', os.environ.get('MODERATION_LOG_DEV',
                           r'C:\Thornswood-Server-Dev\for-bot\moderation.log')),
    # Bans and notes made on the hub, which the site writes beside
    # trouble.json. The game's own /ban and /note are in the two above.
    ('site', os.environ.get('MODERATION_LOG_SITE',
                            os.path.join(os.path.dirname(TROUBLE_FILE), 'moderation.log'))),
]
# Where a staff action is said in Discord (#8627, Patrick's note on q-8627,
# 13 Dec 2026): on the live (Main) server and the site only. The dev server is
# where staff and testers run these commands all day, so a copy of each one is
# a ping nobody needs; from dev he wants only crashes and real trouble, which
# reach Discord through the watchdog and watch_trouble, not this. The dev log
# is still read, so the copies said before this are still taken down when
# their lines expire, and every line stays in moderation.log on the box.
MODERATION_SAID = ('live', 'site')
MODERATION_EVERY = _int_env('MODERATION_EVERY', 30)
# More than this in one look from one server is said as a count, not a wall.
MODERATION_AT_ONCE = 10

_MOD_DID = {
    'kick': 'removed %s from the world',
    'freeze': 'froze %s in place',
    'unfreeze': 'let %s move again',
    'bring': 'brought %s to them',
    'goto': 'went to %s',
    'testroom': 'used Dev test room travel for %s',
    'boardmove': 'moved the notice board in %s',
    'silence': 'silenced %s',
    'unsilence': 'let %s speak again',
    'warn': 'warned %s',
    'watchtrade': 'watched a trade %s was in',
    # From the site's live page (#9079): a line to one person, and one to
    # everybody in the world, said in why. Kick, warn, silence and unsilence
    # from there are the rows above, marked from the site.
    'message': 'sent a message to %s',
    'announce': 'announced to everybody in the world',
    'announceschedule': 'scheduled an in-game announcement',
    'announcecancel': 'cancelled a scheduled announcement',
    'season': 'changed the seasonal calendar',
    'weather': 'changed the hold weather',
    'gameclock': 'changed the realm game clock',
    'worldnpcrules': 'changed a World NPC rule',
    'habitat': 'changed an outdoor habitat rule',
    'trader': 'changed a guild trader',
    'quest': 'changed a staff quest',
    'dungeonpopulation': 'changed a dungeon population',
    'dungeonrest': 'opened a dungeon or started its cooldown',
    'dungeonomen': 'changed a dungeon\'s omen',
    'patrolrules': 'changed the patrol settings',
    # A world event switched on or off (#9721); the event and on or off are in why.
    'worldevent': 'switched a world event',
    'give': 'gave %s',
    'spawn': 'spawned beside %s',
    # The creature is named in why, not in the character fields.
    'despawn': 'despawned a creature',
    'hurt': 'used /hurt on %s',
    'tp': 'sent %s',
    'heal': 'used /heal on %s',
    'rankup': 'advanced a rank for %s',
    'rename': 'renamed %s',
    'setneeds': 'changed a need for %s',
    'tpto': 'teleported to %s for testing',
    # One character, or the whole account, and a character killed for good (#1010).
    'ban': 'banned the character %s',
    'unban': 'lifted the ban on the character %s',
    'banaccount': 'banned the whole account of %s, every character on it',
    'unbanaccount': 'lifted the ban on the account of %s',
    'pk': 'killed %s for good (PK), quietly',
    # An admin undoing a PK made by mistake (#1010, 29 September).
    'unpk': 'undid the PK of %s, so the character can be played again',
    # Held in a realm for a set time (#9812); the why names the realm, until
    # when and the reason.
    'banish': 'banished %s',
    'unbanish': 'ended the banishment of %s',
    'note': 'wrote a note on %s',
    'docsave': 'saved page %s',
    'inboxdone': 'marked inbox report %s done',
    'inboxreopen': 'reopened inbox report %s',
    'inboxdelete': 'deleted inbox report %s',
    'uploaddelete': 'deleted upload %s',
    # Staff at a building's door, from the Office tab of the Esc menu (#2551, Patrick,
    # 17 Oct): the why names the building and its hold, and the rent set.
    'evict': 'ended the claim of %s',
    # Staff ending one claim somebody holds with /unclaim (#7471): the why
    # names the building, the farm or the storage that was let go.
    'unclaim': 'ended a claim held by %s',
    'rent': 'set the rent on the claim of %s',
    'norent': 'took the rent off the claim of %s',
    # Staff picking up somebody's bedroll laid on the road (#8129): the who is
    # its owner, and the why says where it lay.
    'roadbedroll': 'picked up a bedroll %s laid on the road',
    # A free building granted to somebody (#6894): the who is who got it.
    'grant': 'granted a building to %s',
    # Rent handed over in person, marked paid on the Office tab (#3895).
    'rentpaid': 'marked rent paid by %s',
    # Staff on the world's card, the Office tab of the Esc menu (#513): the stage is
    # the who, and the why says from where, to where, and the force.
    'worldpropose': 'proposed moving the world to %s',
    'worldconfirm': 'confirmed moving the world to %s',
    'worlddrop': 'dropped the proposal to move the world to %s',
    'worldcatalogue': 'changed the world stage catalogue for %s',
    # The subject is the company's terms, and why describes the changes.
    'companypropose': 'proposed changes to %s',
    'companydrop': 'dropped proposed changes to %s',
    'companyconfirm': 'confirmed changes to %s',
    # Staff on the crafting card, the Office tab of the Esc menu (#3167): the why says
    # which rank from what to what, or what was given back and why.
    'craftrank': 'raised a rank of %s',
    'craftrecipes': 'handed the newer recipe list to the game of %s',
    'craftgive': 'gave back to %s',
    # Staff on Staff, People in the Esc menu (#9837): the why names the claim,
    # the board, the plot or the gift, with what it was and what it is now.
    'rename claim': 'renamed a claim of %s',
    'assign claim': 'gave a claim to %s',
    'extend claim': 'gave more days to a claim of %s',
    # What somebody had in a city that fell, given back (#10494).
    'give lost things': 'gave back what a fallen city took from %s',
    'give lost claim': 'gave back a place a fallen city took from %s',
    'change locks': 'changed the locks on a claim of %s',
    'forgive rent': 'forgave rent owed by %s',
    'ripen plot': 'ripened a farm plot of %s',
    'clear plot': 'cleared a farm plot of %s',
    'change progression': 'changed the progression of %s',
    'refuse gift': 'said no to a gift for %s',
    'board post': 'posted on the notice boards',
    'board takedown': 'took a notice down from a board',
    'event': 'managed a roleplay event',
    # A party's request for a faction of its own, or for a new name for it, and
    # what staff answered (#10471): the why says which faction, and why not.
    'factionask': 'asked staff for a faction',
    'factionanswer': 'answered the request of %s',
    'resetprogression': 'reset progression settings for %s',
    'shiproutes': 'confirmed changes to the ship routes',
    'cartroads': 'confirmed changes to the cart roads',
    # Staff on Who is down, the Office tab of the Esc menu (#6409): the why says where
    # the person lay, and for a held or run clock the time it had; the
    # downed minutes name nobody, and the why says from what to what.
    'downup': 'stood up %s, who was down',
    'downwake': 'let the wake happen for %s, who was down',
    'downhold': 'held the downed clock of %s',
    'downrun': 'let the downed clock of %s run again',
    'downminutes': 'changed the downed clock',
    # Not staff's doing (#9823): somebody's game went in the middle of a fight
    # with a person, closed or crashed, and the why says where and how long
    # after the last blow.
    'leftfight': 'left in the middle of a fight with %s',
    # Staff saving the XP or Rest tab of the Esc menu (the Server Mechanics
    # package, 14 Dec 2026): names nobody, and the why lists each change.
    'settings': 'changed the game settings',
    'furniture': 'changed furniture rules',
    # Playtest scene commands identify the acting character. Changes made to
    # a character's equipment or progression also name the target.
    'fly': 'changed their flight mode',
    'phase': 'used /phase',
    'godmode': 'changed their invulnerability',
    'invisible': 'changed their visibility',
    'cleareffects': 'used /cleareffects',
    'killall': 'used /killall',
    'tools-off': 'ended scene tools for %s',
    'setclass': 'changed the class of %s',
    'setprofession': 'changed the profession of %s',
    'repair': 'repaired equipment for %s',
    'galleryapprove': 'accepted gallery picture %s',
    'galleryremove': 'removed gallery picture %s',
    'gallerydismiss': 'dismissed a report on gallery picture %s',
    # Not staff: somebody's own /stuck (#414), said as its why reads.
    'stuck': 'used /stuck',
    # Not staff either: the server took somebody idle out of the world (#1142).
    'idle': 'was moved out for being idle',
    # An admin taking gold or a thing back out of a character from the hub's
    # Gold and trades page, done by the game server (#6271): the why says
    # how much of how much was asked, on which server, and why.
    'takeback': 'took back from %s',
    'takebackfailed': 'could not take back from %s',
    # Not staff: 1000 gold or more handed to somebody, flagged by the gold
    # and trade log (#6270), said as its why reads.
    'gold': 'was flagged for gold',
    # Not staff: somebody who is neither staff nor a named tester tried
    # /give, /spawn, /tp, /goto or /where and was refused (#8232). The row
    # names the tool, and whether the chat line had proved whose it was.
    'refusedtool': 'was refused a tester tool',
}


def moderation_text(where, row):
    """
    One line of moderation.log as the staff channel reads it, or None for a
    line that is not one. Names and reasons were typed in the game, so they
    are escaped: nothing in them can ping anybody or dress itself up.
    """
    if isinstance(row, dict) and row.get('did') in ('office', 'jarlclash', 'jarlclear'):
        return office_text(row)
    if not isinstance(row, dict) or row.get('did') not in _MOD_DID:
        return None

    clean = as_typed

    def person(name, pid):
        try:
            pid = int(pid)
        except (TypeError, ValueError):
            pid = 0
        # The hub knows a person by account, not by profile.
        if pid <= 0:
            return clean(name, 40) or 'somebody'
        return '%s (profile %d)' % (clean(name, 40) or 'somebody', pid)

    # /stuck is not a staff action: the person did it to themselves, and the
    # gamemode writes the whole sentence (from where, to where, the account).
    if row['did'] == 'stuck':
        why = clean(row.get('why'), 600) or 'used /stuck.'
        return ('**/stuck on the %s server:** %s %s'
                % (where, person(row.get('byName'), row.get('by')), why))[:1900]

    # Moved out of the world for being idle (#1142): nobody did it to them, so
    # it reads as what happened and why, which the gamemode writes.
    if row['did'] == 'idle':
        why = clean(row.get('why'), 600) or 'nothing from their game for too long'
        return ('**Idle on the %s server:** %s was taken back to the character choice and put in line: %s'
                % (where, person(row.get('whoName'), row.get('who')), why))[:1900]

    # A party asks staff for a faction of its own, or for a new name for it
    # (#10471). Whoever asks is not staff, so it reads as what waits for them.
    if row['did'] == 'factionask':
        return ('**Faction request on the %s server:** %s asks %s. Answer it in the game: Esc, Staff, Businesses and Factions.'
                % (where, person(row.get('byName'), row.get('by')), clean(row.get('why'), 300)))[:1900]

    # A big move of gold (#6270): the gamemode writes the whole sentence, who
    # handed how much to whom and where, with the accounts.
    if row['did'] == 'gold':
        why = clean(row.get('why'), 600) or 'a big move of gold.'
        return ('**Gold flagged on the %s server:** %s' % (where, why))[:1900]

    # A tester tool refused (#8232): the person did nothing to anybody, so it
    # reads as what they tried. The profile on a chat line is the page's own
    # claim until the line is proved (#410), and the refusal comes before
    # that proof, so the line says whether it was proved: one that was not
    # may name somebody who never typed it. Only a proven of true counts.
    if row['did'] == 'refusedtool':
        tool = clean(row.get('tool'), 20) or 'a tester tool'
        proved = (' The line was proved to be theirs.' if row.get('proven') is True else
                  ' The line was not proved to be theirs, so it may name somebody who never typed it.')
        return ('**Tester tool refused on the %s server:** %s tried %s, which is for staff and named testers only.%s'
                % (where, person(row.get('byName'), row.get('by')), tool, proved))[:1900]

    if row['did'] == 'uploaddelete':
        subject = clean(row.get('whoName'), 240) or 'an unnamed upload'
        if row.get('phase') == 'metadata':
            did = 'removed the upload listing for %s' % subject
        else:
            did = _MOD_DID['uploaddelete'] % subject
        return ('**Staff on the site:** %s %s.'
                % (person(row.get('byName'), None), did))[:1900]

    did = _MOD_DID[row['did']]
    gallery_phase = row.get('phase')
    if row['did'] == 'galleryapprove' and gallery_phase == 'updated':
        did = 'updated gallery picture %s'
    elif row['did'] == 'galleryremove' and isinstance(gallery_phase, str):
        did = {
            'approved': 'removed gallery picture %s from the public gallery',
            'pending': 'removed gallery picture %s from the approval queue',
            'reports': 'cleared reports while removing gallery picture %s',
            'file': 'deleted the stored file for gallery picture %s',
            'hidden': 'marked the stored file for gallery picture %s as removed',
        }.get(gallery_phase, did)
    if '%s' in did:
        # Generated picture names exceed the character-name bound. Keep the
        # filename distinct, escaped as typed, without treating it as a person.
        subject = (clean(row.get('whoName'), 240) or 'an unnamed picture') if row['did'] in (
            'galleryapprove', 'galleryremove', 'gallerydismiss') else person(row.get('whoName'), row.get('who'))
        did = did % subject
    try:
        minutes = int(row.get('minutes') or 0)
    except (TypeError, ValueError):
        minutes = 0
    if row['did'] == 'silence' and minutes > 0:
        did += ' for %d minute%s' % (minutes, '' if minutes == 1 else 's')
    why = clean(row.get('why'), 300)
    # A game server's row with from 'site' was asked on the site's live page
    # (#9079): the game server did it and wrote it, so it is said as that
    # server's, and as asked from the site, by the staff member's Discord name.
    if where == 'site':
        head = '**Staff on the site:**'
    elif row.get('from') == 'site':
        head = '**Staff on the %s server, from the site:**' % where
    else:
        head = '**Staff on the %s server:**' % where
    return ('%s %s %s%s'
            % (head, person(row.get('byName'), row.get('by')), did,
               (': ' + why) if why else '.'))[:1900]



# The headings moderation_text has written for one log since it was first
# written (read from the history of bot.py and bot_moderation.py with git log
# -L), for the look at the copies made before #6803 (#4308, bot_reports.py).
# Office posts, summaries and the bot's notices begin otherwise.
def old_action_head(where):
    if where == 'site':
        heads = ('**Staff on the site:** ',)
    else:
        heads = ('**Staff on the %s server, from the site:** ' % where,) + tuple(
            '**%s on the %s server:** ' % (head, where)
            for head in ('Staff', '/stuck', 'Idle', 'Gold flagged'))
    return lambda content: content.startswith(heads)


def _old_action_matches(content, where, row):
    """
    True when a staff-action copy the bot made before #6803 is a copy of this
    line. The wording around it has changed since the first copies, so the
    line's own words are looked for: its why, and the names in it, each as
    typed or as escaped.
    """
    if content == (moderation_text(where, row) or ''):
        return True
    why = str(row.get('why') or '').strip()
    marks = {why[:300], why[:600], as_typed(why, 300), as_typed(why, 600)} - {''}
    names = set()
    for field in ('byName', 'whoName'):
        name = str(row.get(field) or '').strip()
        names |= {name[:40], as_typed(name, 40)}
    names -= {''}
    return (any(mark in content for mark in marks)
            and (not names or any(name in content for name in names)))


def old_action_key(where, lines):
    """The copy_key of the line a staff-action copy is of, or None (#4308)."""
    rows = []
    for line in dict.fromkeys(lines):
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            rows.append((copy_key(line), row))

    return old_copy_key(rows, lambda row: moderation_text(where, row),
                        lambda text, row: _old_action_matches(text, where, row))


def _moderation_lines(path):
    """
    (lines, why, complete). lines is every whole line in one moderation.log, [] when
    there is no file yet (no staff action on that server so far), None when it
    could not be read, and then why says what refused it. A last line with no
    line ending is left for the next look, the same as _watch_log_lines.
    """
    try:
        with open(path, 'rb') as f:
            data = f.read()
    except FileNotFoundError:
        return [], '', False
    except Exception as e:
        return None, '%s: %s' % (type(e).__name__, e), False
    try:
        parts = data.decode('utf-8-sig').split('\n')
    except UnicodeDecodeError as e:
        return None, 'UnicodeDecodeError: %s' % e, False
    lines = [p.rstrip('\r') for p in parts[:-1] if p.strip()]
    complete, why = not parts[-1], ''
    for line in lines:
        try:
            record = json.loads(line)
        except ValueError:
            record = None
        if not isinstance(record, dict):
            complete, why = False, 'InvalidLineError: a complete line is not a JSON object'
            break
    return lines, why, complete


def _moderation_unreadable(unread, where, path, why):
    """
    Say in bot.log when one moderation.log cannot be read, and when it can be
    again, once each rather than every look (#2321). Until #2321 a refused
    read was skipped with nothing logged, so a server whose staff log the
    bot's account could not open said nothing anywhere.
    """
    if why and unread.get(where) != why:
        unread[where] = why
        log('moderation: cannot read %s completely (%s), so source expiry on %s '
            'cannot be proved. Repair corrupt input or read access before '
            'private-copy cleanup can resume. Install-Bot.ps1 gives the bot\'s '
            'account read on that folder.'
            % (path, why, 'the site' if where == 'site' else 'the %s server' % where))
    elif not why and where in unread:
        del unread[where]
        log('moderation: %s can be read again' % path)


async def watch_moderation():
    """Deliver retained unacknowledged actions using durable copy receipts.

    Pending uncertain sends are reconciled before newer actions from that
    source. Unreadable/incomplete input never proves a private copy expired.
    """
    await client.wait_until_ready()
    loop = asyncio.get_running_loop()
    unread = {}
    looked = set()  # Logs whose old copies were looked for since this start.
    log('moderation: reading %s every %ds'
        % (', '.join(p for _, p in MODERATION_LOGS), MODERATION_EVERY))

    while not client.is_closed():
        try:
            state = copy_state(MODERATION_POSTS)
            look = []
            for where, path in MODERATION_LOGS:
                lines, why, complete = await loop.run_in_executor(None, _moderation_lines, path)
                _moderation_unreadable(unread, where, path, why)
                if lines is None:
                    continue
                source = source_key(where, path)
                if state is not None:
                    if await reconcile_copies(state, source, client):
                        _state_write(MODERATION_POSTS, state)
                    if complete:
                        present = {copy_key(line) for line in lines}
                        changed = await forget_copies(state, source, present, client)
                        if await forget_old_copies(state, source, present, client):
                            changed = True
                        if changed:
                            _state_write(MODERATION_POSTS, state)
                        if source not in looked:
                            looked.add(source)
                            look.append((source, old_action_head(where), old_action_key(where, lines)))
                if where not in MODERATION_SAID:
                    continue
                posts = state.get(source, {}) if state is not None else {}
                texts = []
                for line in dict.fromkeys(lines):
                    if copy_key(line) in posts:
                        continue
                    try:
                        text = moderation_text(where, json.loads(line))
                    except ValueError:
                        text = None
                    if text:
                        texts.append((line, text))
                if state is None:
                    if texts and copy_notice((source, 'corrupt', len(texts)),
                                             'moderation: receipt index unreadable; private copies are paused.'):
                        await report_say('**%d staff action%s remain on %s.** Staff copies are '
                                         'paused because their saved receipts cannot be read.'
                                         % (len(texts), '' if len(texts) == 1 else 's', where))
                elif not any('attempt' in post for post in posts.values()):
                    if len(texts) > MODERATION_AT_ONCE:
                        await send_copy(MODERATION_POSTS, state, source,
                                        [copy_key(line) for line, _ in texts],
                                        '**%d staff action%s on %s** since the last look. '
                                        'See %s on the VPS for details.'
                                        % (len(texts), '' if len(texts) == 1 else 's',
                                           'the site' if where == 'site' else 'the %s server' % where, path), client)
                    else:
                        for line, text in texts:
                            if not await send_copy(MODERATION_POSTS, state, source,
                                                   [copy_key(line)], text, client):
                                break
            if look:
                done = copies_looked(MODERATION_LOOKED)
                look = [w for w in look if w[0] not in done]
                if look and not (await look_for_old_copies(MODERATION_POSTS, state, look, client,
                                                           what='staff action'))[2]:
                    try:
                        _state_write(MODERATION_LOOKED, sorted(done | {w[0] for w in look}))
                    except Exception as e:
                        log('moderation: could not write %s, so the look for old copies '
                            'runs again (%s)' % (MODERATION_LOOKED, type(e).__name__))
        except Exception:
            log('moderation: the check itself failed, carrying on:\n'
                + traceback.format_exc())
        await asyncio.sleep(MODERATION_EVERY)
