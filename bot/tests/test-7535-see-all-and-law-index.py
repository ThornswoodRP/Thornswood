"""
test-7535-see-all-and-law-index.py

Two of Patrick's Discord organization picks of 29 Nov 2026 (#7535), A on
each:

  - a "See every faction and hold" role that staff opt into, posted as a
    panel by #9479; Patrick on 21 Dec, on seeing it: "useless clutter", so it
    is gone and the bot takes its post down;
  - an index of the laws in the laws forum (#lawspeakers-saga since its
    rename that day), with tags.

This proves:

  R1 the plan has no See Every Faction and Hold role
  R2 every rank that saw every hold and faction still does, and nobody else
  B1 the bot registers no see-all button and posts no panel
  B2 the panel it recorded is deleted at its start, with its record, once;
     another server's record is kept
  B3 a panel already gone only drops its record; a message that is not the
     bot's panel is never deleted; an unreadable record or no staff channel
     id deletes nothing and says so
  I1 the index lists every post under each of its tags, in the forum's tag
     order, posts with no tag last, a post with two tags under both, and
     never itself
  I2 an empty forum says so; a long one is split into messages of 2,000
     characters or fewer, no line cut
  I3 -Posts makes the index post when it is missing and pins it, a second
     run changes nothing, a new law edits it, a shorter list takes the part
     it no longer needs down
  I4 -Check says it would write and changes nothing; a run without -Posts
     leaves it alone; the plan gives the laws forum its index
  I6 a forum takes one pin: another post's pin comes off, that post is
     otherwise untouched, and the index is pinned; -Check says both steps;
     the audit differs before and not after; an index pinned already changes
     nothing; a refused pin or unpin is a failure that says what is pinned
  I7 the live thread list wins over a stale cache. Ambiguous indexes and
     unreadable lists stop the write. A pin change needs a fresh reading.

bot.py and Apply-Discord.py are imported for real. Every guild, member,
forum, post and message is a stand-in with invented names. Never connects
to anything.
"""
import os
import sys
# bot\, the folder above: the bot's tests sit in bot\tests (#5341), and
# _pyguard and the bot are found from there.
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import asyncio
import contextlib
import importlib.util
import inspect
import io
import json
import tempfile
import types

os.environ.setdefault('DISCORD_TOKEN', 'not-a-real-token')
for _k in ('STAFF_ROLES',):
    os.environ.pop(_k, None)

PASS = []
FAIL = []


def yes(what, cond):
    (PASS if cond else FAIL).append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what)


try:
    import discord
except ImportError:
    print('SKIP  discord.py is not installed here')
    print('')
    print('0 passed, 0 failed')
    sys.exit(0)

import harness_bot  # noqa: E402

bot = harness_bot.whole()
S = sys.modules['bot_see_all']

spec = importlib.util.spec_from_file_location(
    'build_discord_7535', os.path.join(HERE, 'Apply-Discord.py'))
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)

ME = 1
SAID = []
S.log = lambda *a: SAID.append(' '.join(str(x) for x in a))
S.client = types.SimpleNamespace(user=types.SimpleNamespace(id=ME))


def run(coro):
    return asyncio.run(coro)


def quiet(coro):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        got = run(coro)
    return got, out.getvalue()


# ------------------------------------------------------------------ R --
# Patrick, 21 Dec 2026, on the panel: "useless clutter". The role is gone.
yes('R1 the plan has no See Every Faction and Hold role',
    not hasattr(B, 'SEE_ALL')
    and 'See Every Faction and Hold' not in [n for n, c, h, p in B.ROLES]
    and 'See Every Faction and Hold' not in B.ROLE_DOES)
yes('R2 the ranks that saw every hold and faction still do, and nobody else',
    set(B.HOLD_STAFF) == set(B.COUNCIL_ROLES) | {'Dev', 'Gamemaster', 'Trial Gamemaster',
                                                  'Loremaster', 'Moderator'}
    and set(B.FACTION_STAFF) == set(B.COUNCIL_ROLES) | {'Gamemaster', 'Trial Gamemaster',
                                                        'Loremaster'})


# ------------------------------------------------------------------ B --
class Message(object):
    def __init__(self, mid, author_id, ids):
        self.id = mid
        self.author = types.SimpleNamespace(id=author_id)
        self.components = ([types.SimpleNamespace(children=[
            types.SimpleNamespace(custom_id=i) for i in ids])] if ids else [])
        self.deleted = False

    async def delete(self):
        self.deleted = True


class Channel(object):
    def __init__(self, name, messages=(), cid=4100):
        self.name = name
        self.id = cid
        self.messages = list(messages)

    async def fetch_message(self, mid):
        for m in self.messages:
            if m.id == mid:
                return m
        raise discord.NotFound(types.SimpleNamespace(status=404, reason='Not Found'),
                               {'message': 'Unknown Message', 'code': 10008})


def guild_with(*channels):
    return types.SimpleNamespace(
        id=77, name='Thornswood',
        get_channel=lambda cid: next((c for c in channels if c.id == cid), None))


def record(rec):
    with open(S.SEE_ALL_POST, 'w', encoding='utf-8') as f:
        if isinstance(rec, str):
            f.write(rec)
        else:
            json.dump(rec, f)


def recorded():
    with open(S.SEE_ALL_POST, encoding='utf-8') as f:
        return json.load(f)


core = inspect.getsource(sys.modules['bot_core'])
ready = inspect.getsource(sys.modules['bot_ready'])
yes('B1 the bot registers no see-all button and posts no panel',
    'SeeAllPanel' not in core and 'ensure_see_all_panel' not in ready
    and not hasattr(S, 'SeeAllPanel') and not hasattr(S, 'ensure_see_all_panel')
    and 'await take_down_see_all_panel(g)' in ready)
yes('B1 nothing in the takedown can post', '.send(' not in inspect.getsource(S))

S.WATCH_ID = 4100
_scratch = tempfile.mkdtemp()
S.SEE_ALL_POST = os.path.join(_scratch, 'see-all-panel.json')

panel = Message(5, ME, ['thornswood:see-all'])
alert = Message(6, ME, [])
room = Channel('staff-announcements', [alert, panel])
record({'77': 5})
run(S.take_down_see_all_panel(guild_with(room)))
yes('B2 the recorded panel is taken down and nothing else is touched',
    panel.deleted and not alert.deleted)
yes('B2 and its record goes with it', not os.path.exists(S.SEE_ALL_POST))
run(S.take_down_see_all_panel(guild_with(room)))
yes('B2 a second start does nothing', not os.path.exists(S.SEE_ALL_POST))

record({'77': 5, '88': 12})
panel2 = Message(5, ME, ['thornswood:see-all'])
run(S.take_down_see_all_panel(guild_with(Channel('staff-announcements', [panel2]))))
yes('B2 another server\'s record is kept',
    panel2.deleted and recorded() == {'88': 12})

record({'77': 7})
run(S.take_down_see_all_panel(guild_with(Channel('staff-announcements'))))
yes('B3 a panel already deleted by hand only drops its record',
    not os.path.exists(S.SEE_ALL_POST))

theirs = Message(8, 999, ['thornswood:see-all'])
plain = Message(9, ME, [])
record({'77': 8})
SAID.clear()
run(S.take_down_see_all_panel(guild_with(Channel('staff-announcements', [theirs]))))
record({'77': 9})
run(S.take_down_see_all_panel(guild_with(Channel('staff-announcements', [plain]))))
yes('B3 a message that is not the bot\'s panel is never deleted, and the log says so',
    not theirs.deleted and not plain.deleted
    and sum('left alone' in s for s in SAID) == 2)

record('{not json')
SAID.clear()
kept = Message(5, ME, ['thornswood:see-all'])
run(S.take_down_see_all_panel(guild_with(Channel('staff-announcements', [kept]))))
yes('B3 a record that will not read deletes nothing and says so',
    not kept.deleted and any('cannot be read' in s for s in SAID)
    and os.path.exists(S.SEE_ALL_POST))
record({'77': 5})
SAID.clear()
S.WATCH_ID = 0
run(S.take_down_see_all_panel(guild_with(Channel('staff-announcements', [kept]))))
yes('B3 with no staff channel id nothing is deleted, the record is kept and the log says so',
    not kept.deleted and os.path.exists(S.SEE_ALL_POST)
    and any('staff-channel.txt' in s for s in SAID))
S.WATCH_ID = 4100


# ------------------------------------------------------------------ I --
TAGS = ['Hold law', 'Kingdom law', 'Lore']
posts = [(11, ['Kingdom law']), (12, ['Hold law']), (13, []), (14, ['Lore', 'Hold law']),
         (15, ['Not a tag of this forum'])]
chunks = B.law_index_text('Index of the laws', TAGS, posts + [(99, ['Lore'])], skip=99)
text = '\n'.join(chunks)
yes('I1 one message, the title first', len(chunks) == 1 and text.startswith('# Index of the laws\n'))
yes('I1 each tag in the forum\'s order, the untagged last',
    text.index('**Hold law**') < text.index('**Kingdom law**') < text.index('**Lore**')
    < text.index('**No tag yet**'))
hold = text.split('**Hold law**')[1].split('**Kingdom law**')[0]
lore = text.split('**Lore**')[1].split('**No tag yet**')[0]
notag = text.split('**No tag yet**')[1]
yes('I1 a post with two tags is under both, and one with an unknown tag counts as untagged',
    '<#12>' in hold and '<#14>' in hold and '<#14>' in lore
    and '<#13>' in notag and '<#15>' in notag)
yes('I1 the index never lists itself', '<#99>' not in text)
empty = B.law_index_text('Index of the laws', TAGS, [])
yes('I2 an empty forum says so', empty[-1].endswith('Nothing is written here yet.'))
many = B.law_index_text('Index of the laws', ['Hold law'],
                        [(10 ** 17 + i, ['Hold law']) for i in range(400)])
lines = [ln for c in many for ln in c.split('\n')]
yes('I2 a long index is split into messages of 2,000 characters or fewer, no line cut',
    len(many) > 1 and all(len(c) <= 2000 for c in many)
    and sum(1 for ln in lines if ln.startswith('- <#')) == 400
    and all(ln == '' or ln.startswith(('# ', 'Every', '**', '- <#')) for ln in lines))


class Tag(object):
    def __init__(self, name):
        self.name = name


def no_pin(status, text, code):
    return discord.HTTPException(types.SimpleNamespace(status=status, reason='refused'),
                                 {'message': text, 'code': code})


class Post(object):
    def __init__(self, tid, name, owner, tags=(), forum=None):
        self.id = tid
        self.name = name
        self.owner_id = owner
        self.applied_tags = [Tag(t) for t in tags]
        self.archived = False
        self.flags = types.SimpleNamespace(pinned=False)
        self.msgs = []
        self.forum = forum
        self.parent_id = forum.id

    def history(self, limit=None, oldest_first=False):
        msgs = list(self.msgs)

        async def gen():
            for m in msgs:
                yield m
        return gen()

    async def send(self, content):
        m = Said2(self, content)
        self.msgs.append(m)
        self.forum.calls.append('send')
        return m

    async def edit(self, pinned=None, archived=None):
        if pinned is not None:
            if self.forum.refuse == (self.id, pinned):
                raise no_pin(403, 'Missing Permissions', 50013)
            # Discord's rule: one pinned post in a forum.
            if pinned and any(p.flags.pinned for p in self.forum.threads + self.forum.archived
                              if p is not self):
                raise no_pin(400, 'Maximum number of pinned threads in a forum channel '
                                  'has been reached', 30047)
            self.flags.pinned = pinned
            self.forum.calls.append('pin' if pinned else 'unpin %d' % self.id)
        if archived is not None:
            self.archived = archived


class Said2(object):
    def __init__(self, post, content):
        self.post = post
        self.author = types.SimpleNamespace(id=ME)
        self.content = content

    async def edit(self, content=None):
        self.content = content
        self.post.forum.calls.append('edit')

    async def delete(self):
        self.post.msgs.remove(self)
        self.post.forum.calls.append('delete')


class Forum(object):
    def __init__(self, laws):
        self.id = 100
        self.name = 'lawspeakers-saga'
        self.category = types.SimpleNamespace(name='In Character')
        self.type = discord.ChannelType.forum
        self.guild = types.SimpleNamespace(me=types.SimpleNamespace(id=ME),
                                           active_threads=self.active_threads, channels=[self])
        self.available_tags = [Tag(t) for t in TAGS]
        self.threads = []
        self.archived = []
        self.calls = []
        self.refuse = None   # (post id, pinned): the edit Discord turns down
        for i, (name, tags, gone) in enumerate(laws):
            p = Post(500 + i, name, 77, tags, self)
            p.archived = gone
            (self.archived if gone else self.threads).append(p)

    async def active_threads(self):
        return list(self.threads)

    def archived_threads(self, limit=None):
        posts = list(self.archived)

        async def gen():
            for p in posts:
                yield p
        return gen()

    async def create_thread(self, name=None, content=None, reason=None):
        p = Post(900, name, ME, (), self)
        m = Said2(p, content)
        p.msgs.append(m)
        self.threads.append(p)
        self.calls.append('make')
        return types.SimpleNamespace(thread=p, message=m)


def index_of(forum):
    return next((p for p in forum.threads if p.owner_id == ME), None)


forum = Forum([('The Hierarchy of a Hold', ['Hold law'], False),
               ('Old laws', ['Kingdom law'], True)])
B.CHECK, B.POSTS = False, True
B.failed[:] = []
_, out = quiet(B.write_index(forum, 'Index of the laws'))
made = index_of(forum)
yes('I3 -Posts makes the index post, pinned, listing open and archived laws',
    made is not None and made.name == 'Index of the laws' and made.flags.pinned
    and '<#500>' in made.msgs[0].content and '<#501>' in made.msgs[0].content
    and 'wrote' in out and B.failed == [])
forum.calls[:] = []
_, out = quiet(B.write_index(forum, 'Index of the laws'))
yes('I3 a second run changes nothing', forum.calls == [] and 'same' in out)
forum.threads.append(Post(502, 'Of thanes', 77, ['Hold law'], forum))
_, out = quiet(B.write_index(forum, 'Index of the laws'))
yes('I3 a new law edits the index where it stands',
    forum.calls == ['edit'] and '<#502>' in made.msgs[0].content and len(made.msgs) == 1)
made.msgs.append(Said2(made, 'a part from a longer list'))
forum.calls[:] = []
_, out = quiet(B.write_index(forum, 'Index of the laws'))
yes('I3 a part it no longer needs is taken down', forum.calls == ['delete'] and len(made.msgs) == 1)

fresh = Forum([('The Hierarchy of a Hold', ['Hold law'], False)])
B.CHECK, B.POSTS = True, True
_, out = quiet(B.write_index(fresh, 'Index of the laws'))
yes('I4 -Check says it would write and changes nothing',
    fresh.calls == [] and 'would write' in out)
B.CHECK, B.POSTS = False, False
_, out = quiet(B.write_index(fresh, 'Index of the laws'))
yes('I4 without -Posts it is left alone', fresh.calls == [] and 'left alone' in out)
laws = [s for _, specs in B.PLAN for s in specs if s['name'] == 'lawspeakers-saga']
yes('I4 the plan gives the laws forum its index',
    len(laws) == 1 and laws[0].get('index') == 'Index of the laws' and laws[0]['kind'] == 'forum')
src = inspect.getsource(B.apply_changes)
yes('I4 a run of the plan\'s changes looks at the index every time',
    'planned_indexes(guild)' in src and 'write_index' in src)

# #9736: the gate runs Apply-Discord without -Whole, and -Posts goes only
# with -Whole, so a run of the plan's changes has to write the index itself.
fresh = Forum([('The Hierarchy of a Hold', ['Hold law'], False)])
B.CHECK, B.POSTS = False, False
B.failed[:] = []
_, out = quiet(B.write_index(fresh, 'Index of the laws', write=True))
made = index_of(fresh)
yes('I5 a run that writes it makes the index without -Posts, pinned',
    made is not None and made.flags.pinned and '<#500>' in made.msgs[0].content
    and 'wrote' in out and B.failed == [])
B.CHECK = True
other = Forum([('The Hierarchy of a Hold', ['Hold law'], False)])
_, out = quiet(B.write_index(other, 'Index of the laws', write=True))
yes('I5 and -Check on that run says it would write, and changes nothing',
    other.calls == [] and 'would write' in out)
fresh.calls[:] = []
_, out = quiet(B.write_index(fresh, 'Index of the laws', write=True))
yes('I5 and -Check says same for an index that is right, and changes nothing',
    fresh.calls == [] and 'same' in out and 'would write' not in out)
B.CHECK = False
yes('I5 a run of the plan\'s changes writes it, with or without -Posts',
    'write_index(ch, title, write=True)' in src)
ps1 = open(os.path.join(HERE, '..', 'scripts', 'deploy', 'Apply-Discord.ps1'), encoding='utf-8').read()
yes('I5 (Apply-Discord.ps1 still takes -Posts only with -Whole, which is why)',
    "-Posts and -Only go with -Whole" in ps1)

# Patrick, 25 Dec 2026: the index takes the forum's one pin, and the post
# pinned there by hand is kept.
TITLE = 'Index of the laws'


def hand_pinned():
    f = Forum([('The Hierarchy of a Hold', ['Hold law'], False),
               ('Old laws', ['Kingdom law'], True)])
    f.threads[0].msgs.append(Said2(f.threads[0], 'The law as it was written.'))
    f.threads[0].flags.pinned = True
    B.failed[:] = []
    return f, f.threads[0]


def drift(f):
    return run(B.index_drift(f, TITLE, ME))


B.CHECK, B.POSTS = True, False
forum, law = hand_pinned()
before = drift(forum)
_, out = quiet(B.write_index(forum, TITLE, write=True))
yes('I6 -Check says it would unpin the other post and pin the index, and changes nothing',
    'would unpin #lawspeakers-saga: "The Hierarchy of a Hold"' in out
    and 'would pin' in out and forum.calls == [] and law.flags.pinned)
yes('I6 the audit says the index is missing and the other post is pinned',
    len(before) == 2 and 'no index post' in before[0]
    and '"The Hierarchy of a Hold" is pinned' in before[1])
B.CHECK = False
_, out = quiet(B.write_index(forum, TITLE, write=True))
made = index_of(forum)
yes('I6 the other post is unpinned first, then the index is pinned, with no failure',
    forum.calls == ['make', 'unpin 500', 'pin'] and made.flags.pinned
    and not law.flags.pinned and B.failed == [])
yes('I6 the other post is kept, its words and name as they were',
    law in forum.threads and law.name == 'The Hierarchy of a Hold' and not law.archived
    and [m.content for m in law.msgs] == ['The law as it was written.'])
yes('I6 the audit after it shows no difference', drift(forum) == [])
forum.calls[:] = []
_, out = quiet(B.write_index(forum, TITLE, write=True))
yes('I6 with the index already pinned a run changes nothing',
    forum.calls == [] and 'same' in out and B.failed == [] and made.flags.pinned)
B.CHECK = True
_, out = quiet(B.write_index(forum, TITLE, write=True))
yes('I6 -Check confirms the existing pin without proposing a change',
    'already pinned' in out and 'would pin' not in out and 'would unpin' not in out
    and 'same' in out and forum.calls == [])
B.CHECK = False

# The live server on 24 Dec: the index is there, unpinned, beside the other.
forum, law = hand_pinned()
law.flags.pinned = False
quiet(B.write_index(forum, TITLE, write=True))
made = index_of(forum)
made.flags.pinned, law.flags.pinned = False, True
forum.calls[:] = []
yes('I6 the audit says an index that is there and not pinned',
    drift(forum)[0].startswith('its index post is not pinned') and len(drift(forum)) == 2)
_, out = quiet(B.write_index(forum, TITLE, write=True))
yes('I6 an index already written only has the pin moved to it',
    forum.calls == ['unpin 500', 'pin'] and B.failed == [] and drift(forum) == [])

forum, law = hand_pinned()
forum.refuse = (900, True)
_, out = quiet(B.write_index(forum, TITLE, write=True))
yes('I6 a pin refused after the unpin is a failure that names the post that lost it',
    len(B.failed) == 1 and 'could not be pinned' in B.failed[0]
    and 'already off "The Hierarchy of a Hold"' in B.failed[0]
    and 'nothing is pinned there' in B.failed[0]
    and 'unpinned' in out and 'wrote' not in out)
forum.refuse = None
B.failed[:] = []
quiet(B.write_index(forum, TITLE, write=True))
yes('I6 and the next run pins the index', index_of(forum).flags.pinned and B.failed == [])

forum, law = hand_pinned()
forum.refuse = (500, False)
_, out = quiet(B.write_index(forum, TITLE, write=True))
yes('I6 an unpin refused is a failure, and the other post keeps its pin',
    len(B.failed) == 1 and 'could not be taken off "The Hierarchy of a Hold"' in B.failed[0]
    and law.flags.pinned and not index_of(forum).flags.pinned and 'unpinned' not in out)
B.failed[:] = []

# The cache misses the index, holds a deleted law and still shows a pin
# which was moved. Discord lists an active post twice across the two reads.
forum, stale = hand_pinned()
index = Post(900, TITLE, ME, forum=forum)
index.flags.pinned = True
law = Post(501, 'Old laws', 77, ['Kingdom law'], forum)
other = Post(902, TITLE, ME, forum=forum)
other.parent_id = 202
other.flags.pinned = True


async def current_posts():
    return [index, law, other]


forum.guild.active_threads = current_posts
forum.guild.channels.append(types.SimpleNamespace(id=202, name=forum.name,
                                                 category=types.SimpleNamespace(name='Other')))
forum.calls[:] = []
yes('I7 the audit finds the live pin in this forum even with a stale cache', drift(forum) == [])
quiet(B.write_index(forum, TITLE, write=True))
yes('I7 only the real index changes, each law once and no other forum',
    forum.calls == ['send'] and len(index.msgs) == 1 and stale.flags.pinned and other.flags.pinned
    and index.msgs[0].content.count('<#501>') == 1 and '<#500>' not in index.msgs[0].content
    and '<#902>' not in index.msgs[0].content and B.failed == [])

forum, law = hand_pinned()
index = Post(900, TITLE, ME, forum=forum)
forum.threads.append(index)
duplicate = Post(901, TITLE, ME, forum=forum)
duplicate.archived = True
forum.archived.append(duplicate)
yes('I7 the audit names multiple indexes owned by the bot', '2 index posts' in ' '.join(drift(forum)))
quiet(B.write_index(forum, TITLE, write=True))
yes('I7 two bot indexes leave every post and pin alone',
    forum.calls == [] and law.flags.pinned and len(B.failed) == 1 and '2 index posts' in B.failed[0])
forum.archived.remove(duplicate)
index.archived, index.flags.pinned, law.flags.pinned = True, True, False
forum.threads.remove(index)
forum.archived.append(index)
yes('I7 an archived index is not a clean audit even if its flag says pinned',
    'archived' in ' '.join(drift(forum)))

forum, law = hand_pinned()
second = Post(902, 'A second law', 77, forum=forum)
second.flags.pinned = True
forum.threads.append(second)
quiet(B.write_index(forum, TITLE, write=True))
yes('I7 conflicting pin flags leave both posts alone',
    forum.calls == [] and law.flags.pinned and second.flags.pinned and len(B.failed) == 1
    and '2 pinned posts' in B.failed[0] and '2 pinned posts' in ' '.join(drift(forum)))

forum, law = hand_pinned()
forum.guild.channels.append(types.SimpleNamespace(id=203, name=forum.name, category=forum.category))
quiet(B.write_index(forum, TITLE, write=True))
yes('I7 same-named channels in one category stop the write and the audit reports them',
    forum.calls == [] and law.flags.pinned and len(B.failed) == 1
    and 'same name' in B.failed[0] and 'same name' in ' '.join(drift(forum)))

forum, law = hand_pinned()
forum.type = discord.ChannelType.text
quiet(B.write_index(forum, TITLE, write=True))
yes('I7 a text channel with the right name cannot hold the laws index',
    forum.calls == [] and len(B.failed) == 1 and 'not a forum' in ' '.join(drift(forum)))


async def unavailable():
    raise no_pin(403, 'Missing Permissions', 50013)


forum, law = hand_pinned()
forum.guild.active_threads = unavailable
yes('I7 the audit reports a failed active list', '403' in ' '.join(drift(forum)))
quiet(B.write_index(forum, TITLE, write=True))
yes('I7 a failed active list never makes a second index or moves a pin',
    forum.calls == [] and law.flags.pinned and len(B.failed) == 1 and '403' in B.failed[0])

forum, law = hand_pinned()
index = Post(900, TITLE, ME, forum=forum)
forum.threads.append(index)


async def unconfirmed(pinned=None):
    # Even the edit's local object looks right. The next read disagrees.
    index.flags.pinned = pinned
    forum.threads[-1] = Post(index.id, TITLE, ME, forum=forum)
    forum.calls.append('requested pin')


index.edit = unconfirmed
_, out = quiet(B.write_index(forum, TITLE, write=True))
yes('I7 a successful edit without the pin on Discord cannot count as applied',
    'requested pin' in forum.calls and len(B.failed) == 1
    and 'pin' in B.failed[0] and 'wrote' not in out)
B.failed[:] = []

print('')
print('%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
