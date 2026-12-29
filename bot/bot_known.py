"""
The site's Known Issues page, and the watcher that keeps the forums and it.

Part of the bot: bot.py loads it (#5357).
"""
import asyncio
import json
import os

from bot_core import _state_read, _state_write, client, log
from bot_testing import (DEV_TASKS_NAME, DIRECT_STATE, KNOWN_NAME, KNOWN_STATE,
    SETUP_STATE, TASKS_NAME, _channel_named, _setup_rec, _utc_stamp,
    dev_tasks_forum, direct_tasks_once)
from bot_github import KNOWN_EVERY, github_token, pass_failure
from bot_forums import dev_tasks_once, known_issues_once, test_tasks_once, thread_deleted
from bot_reports import report_say


# Issue #3140 (Patrick): the site's Known Issues page is built from the board,
# so it cannot go stale. Until then it was a board typed into
# site/data/board.json, which kept NPC behaviour that #504 had fixed. The bot
# already reads the board for the Discord forums, with the one issues token
# there is, so it writes the posts that are up in #known-issues, the same
# list, each as its title, its words and where it was found (Main, Dev), into
# one file the site reads. One rule decides both: known_issues_once.
#
# The file is PUBLIC_LISTS_FILE, in the site's data\from-bot folder, which
# holds only what the bot writes for the site: the site makes it, and
# Install-Bot.ps1 gives the bot's account Modify on it and nothing else of the
# site's (the other way round from for-bot, #1102). It is written whole after
# every pass, with the time of the pass, so the site can say how old it is; a
# list the bot could not read this pass is left out rather than written
# empty, and the site says it could not be read.
PUBLIC_LISTS_FILE = os.environ.get(
    'PUBLIC_LISTS_FILE', r'C:\Thornswood-Docs\data\from-bot\lists.json')


def known_list(state):
    """The posts up in #known-issues, as the site shows them: title, words
       and where (Main, Dev), by issue number. The records hold each post's
       sig, which is exactly what went up (_sig)."""
    out = []
    for key in sorted((state.get('issues') or {}), key=int):
        sig = str((state['issues'][key] or {}).get('sig') or '')
        if not sig:
            continue
        title, rest = (sig.split('\n', 1) + [''])[:2]
        body, _, tags = rest.rpartition('\n')
        out.append({'title': title, 'text': body,
                    'where': [t for t in tags.split(',') if t]})
    return out


def write_public_lists(known, path=None, now=None):
    """Writes the site's list: known as the pass made it, or None when it
       could not be read this pass, and so left out."""
    data = {'at': now or _utc_stamp()}
    if known is not None:
        data['known'] = known
    _state_write(path or PUBLIC_LISTS_FILE, data)
    return data


def _known_save(state, path=None):
    clean = dict((k, v) for k, v in state.items() if not k.startswith('_'))
    _state_write(path or KNOWN_STATE, clean)
    state.pop('_dirty', None)


def _known_read():
    """This index must be an object; broken input is never an empty index."""
    try:
        with open(KNOWN_STATE, encoding='utf-8') as f:
            state = json.load(f)
    except FileNotFoundError:
        return {}  # Preserve the first-start behavior before an index exists.
    except (OSError, ValueError):
        return None
    return state if isinstance(state, dict) else None


@client.event
async def on_raw_thread_delete(payload):
    # A deleted post, the bot's own or anybody's: the next pass over its
    # forum asks whether a record still points at it (gone_posts, #8128).
    thread_deleted(payload.parent_id, payload.thread_id)


async def watch_direct_tasks():
    """Tells the author of a test task posted straight into a forum what it
       still needs (direct_tasks_once, #8829). It asks GitHub nothing, so it
       runs with no token."""
    await client.wait_until_ready()
    said_unread = False
    while not client.is_closed():
        try:
            rec = _state_read(DIRECT_STATE)
            if rec is None:
                if not said_unread:
                    log('direct test tasks: %s cannot be read, so no note is written '
                        'until it is repaired' % DIRECT_STATE)
                said_unread = True
            else:
                said_unread = False
                forums = []
                for g in client.guilds:
                    for server, forum in (('Main', _channel_named(g, TASKS_NAME, ('forum',))),
                                          ('Dev', dev_tasks_forum(g))):
                        if forum is not None:
                            forums.append((server, forum))
                if forums:
                    changed = await direct_tasks_once(forums, rec, client.user.id)
                    if changed:
                        log('direct test tasks: %d note(s) written or changed' % changed)
        except Exception as e:
            log('direct test tasks: a pass failed: %s' % pass_failure(e))
        await asyncio.sleep(KNOWN_EVERY)


async def watch_known_issues():
    await client.wait_until_ready()
    state = None
    blocked_before = ''
    warning_attempted = False
    said_text = said_dev = said_lists = False
    while not client.is_closed():
        try:
            token_ready = bool(github_token())
            disk_state = _known_read() if token_ready else None
            blocked = ('no GitHub token is available (GITHUB_TOKEN_FILE).'
                       if not token_ready else
                       'the saved known-issues index cannot be read as an object. Repair known-issues.json.'
                       if disk_state is None else '')
            if blocked:
                if blocked != blocked_before:
                    blocked_before, warning_attempted = blocked, False
                    log('known issues: updates paused: ' + blocked)
                if not warning_attempted:
                    # One best-effort warning per condition episode. An unknown
                    # send outcome must not cause repeated staff posts.
                    warning_attempted = True
                    try:
                        await report_say('Known-issue and test-task updates are paused: ' + blocked +
                                         ' No forum or site-list updates will run until it is restored.')
                    except Exception as e:
                        # A warning failure is not a failed forum pass: it must
                        # never save dirty live metadata over the blocked index.
                        log('known issues: staff warning could not be confirmed (%s); '
                            'updates remain paused' % type(e).__name__)
                await asyncio.sleep(KNOWN_EVERY)
                continue
            if state is None:
                state = disk_state
            # Readability probes never replace live partial-save metadata.
            if blocked_before:
                log('known issues: prerequisites restored; updates are resuming')
                blocked_before = ''
            known = tasks = dev = None
            for g in client.guilds:
                known = known or _channel_named(g, KNOWN_NAME, ('forum',))
                tasks = tasks or _channel_named(g, TASKS_NAME, ('forum',))
                # By the id the one-time setup recorded, read each pass so a
                # setup run while the bot is up is picked up without a restart.
                dev = dev or dev_tasks_forum(g)
                if (dev is None and not said_dev
                        and _setup_rec(g).get('dev_tasks_id')):
                    log('known issues: the #%s recorded in %s (id %s) is not on '
                        'the server, so dev test tasks are not posted. The '
                        'one-time step (python bot.py --setup-channels --apply) '
                        'makes it again.' % (DEV_TASKS_NAME, SETUP_STATE,
                                             _setup_rec(g).get('dev_tasks_id')))
                    said_dev = True
                if known is None and not said_text and _channel_named(g, KNOWN_NAME, ('text',)):
                    log('known issues: #%s is still a text channel. The one-time '
                        'step (python bot.py --setup-channels --apply) makes it '
                        'a forum.' % KNOWN_NAME)
                    said_text = True
            me = getattr(client.user, 'id', None)
            if known is not None:
                posted, edited, removed = await known_issues_once(
                    known, state, save=_known_save, me_id=me)
                if posted or edited or removed:
                    log('known issues: posted %s, edited %s, removed %s'
                        % (posted or 'none', edited or 'none', removed or 'none'))
            if tasks is not None:
                posted, edited, removed = await test_tasks_once(
                    tasks, state, save=_known_save, me_id=me)
                if posted or edited or removed:
                    log('test tasks: posted %s, edited %s, removed %s'
                        % (posted or 'none', edited or 'none', removed or 'none'))
            if dev is not None:
                posted, edited, removed = await dev_tasks_once(
                    dev, state, save=_known_save, me_id=me)
                if posted or edited or removed:
                    log('dev test tasks: posted %s, edited %s, removed %s'
                        % (posted or 'none', edited or 'none', removed or 'none'))
            # The site's list (#3140): only when #known-issues was kept this
            # pass, since it is that forum's list.
            if state.get('_dirty'):
                _known_save(state)
            try:
                write_public_lists(known_list(state) if known is not None else None)
            except OSError as e:
                if not said_lists:
                    log('known issues: could not write the site\'s list to %s '
                        '(%s). Install-Bot.ps1 gives the bot Modify on that '
                        'folder once Deploy-Docs.ps1 has made it.'
                        % (PUBLIC_LISTS_FILE, type(e).__name__))
                    said_lists = True
            else:
                said_lists = False
        except Exception as e:
            log('known issues: a pass failed: %s' % pass_failure(e))
            # What it read before it failed is kept, so the next pass does
            # not read it again, after a restart as well (#5184).
            if state is not None and state.get('_dirty'):
                try:
                    _known_save(state)
                except OSError as e2:
                    log('known issues: could not save %s after the failed '
                        'pass (%s)' % (KNOWN_STATE, type(e2).__name__))
        await asyncio.sleep(KNOWN_EVERY)
