"""
test-7535-see-all-and-law-index.py

Two of Patrick's Discord organization picks of 29 Nov 2026 (#7535), A on
each:

  - a "See every faction and hold" role that staff opt into;
  - an index of the laws in the laws forum (#lawspeakers-saga since its
    rename that day), with tags.

This proves:

  R1 See Every Faction and Hold is in the plan, made by the build, not shown
     on its own, with no permissions of its own
  R2 it sees and talks in every hold's hall, court and guard and every
     faction's chat and leadership, reads their announcements, and sees each
     faction's seats panel; it is not in any staff space or #staff-general
  R3 nobody gains or loses anything else: every role that saw a hold or a
     faction before still does
  B1 the button is in #staff-updates, found by its id and never by a
     channel's name, persistent, and the bot registers it and puts it up at
     its start
  B2 a staff member presses it on and off; somebody not on staff gets
     nothing; the bot's staff ranks are the plan's
  B3 the panel is posted once and its message id written down, rewritten
     when its words are old, left alone when current however many alerts
     came after it, posted again when deleted by hand; an unreadable record
     or no channel id posts nothing and says so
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
import itertools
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

_ids = itertools.count(9000)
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
SEE = B.SEE_ALL
planned = dict((n, (c, h, p)) for n, c, h, p in B.ROLES)
yes('R1 See Every Faction and Hold is in the plan, not shown apart, with no permissions',
    SEE == 'See Every Faction and Hold' and SEE in planned
    and planned[SEE][1] is False and planned[SEE][2].value == 0
    and SEE not in B.NOT_MADE and B._made_by(SEE) == 'the build')


def audience(spec, catname):
    hold = catname if catname in B.HOLDS else None
    faction = next((f for f in B.FACTIONS if f == catname), None)
    r, t, p = B.mode_audience(spec['mode'], hold=spec.get('hold') or hold,
                              space=spec.get('space'),
                              faction=spec.get('faction') or faction)
    return set(r), set(t), set(p)


hold_specs, faction_specs, others = [], [], []
for catname, specs in B.PLAN:
    for s in specs:
        if s['mode'].startswith('hold'):
            hold_specs.append((catname, s))
        elif s['mode'].startswith('faction'):
            faction_specs.append((catname, s))
        else:
            others.append((catname, s))


def sees(spec, catname):
    r, t, p = audience(spec, catname)
    return SEE in r or SEE in t or SEE in p


def talks(spec, catname):
    return SEE in audience(spec, catname)[1]


yes('R2 it sees every hold and faction channel (%d and %d of them)'
    % (len(hold_specs), len(faction_specs)),
    len(hold_specs) == 5 * len(B.HOLDS) and len(faction_specs) == 5 * len(B.FACTIONS)
    and all(sees(s, c) for c, s in hold_specs + faction_specs))
yes('R2 it talks in every hall, court, guard, faction chat and leadership, and only reads '
    'the announcements and the seats',
    all(talks(s, c) == (s['mode'] not in ('holdread', 'factionread', 'factionseats'))
        for c, s in hold_specs + faction_specs))
yes('R2 it opens no staff space, staff channel or public channel',
    not any(sees(s, c) for c, s in others))
yes('R2 every hold and faction category lets it in',
    all(SEE in B.mode_audience('hold', hold=h)[1] for h in B.HOLDS)
    and all(SEE in B.mode_audience('faction', faction=f)[1] for f in B.FACTIONS))
yes('R3 the ranks that saw every hold and faction still do',
    set(B.HOLD_STAFF) == set(B.COUNCIL_ROLES) | {'Dev', 'Gamemaster', 'Trial Gamemaster',
                                                  'Loremaster', 'Moderator', SEE}
    and set(B.FACTION_STAFF) == set(B.COUNCIL_ROLES) | {'Gamemaster', 'Trial Gamemaster',
                                                        'Loremaster', SEE})


# ------------------------------------------------------------------ B --
class Role(object):
    def __init__(self, name, position=1):
        self.id = next(_ids)
        self.name = name
        self.position = position

    def __lt__(self, other):
        return self.position < other.position


class Person(object):
    def __init__(self, roles=()):
        self.id = next(_ids)
        self.roles = list(roles)

    async def add_roles(self, role, reason=None):
        self.roles.append(role)

    async def remove_roles(self, role, reason=None):
        self.roles.remove(role)


class Said(object):
    def __init__(self):
        self.text = None

    async def send_message(self, text, ephemeral=False):
        self.text = (text, ephemeral)


class Message(object):
    def __init__(self, author_id, content, ids):
        self.author = types.SimpleNamespace(id=author_id)
        self.content = content
        self.components = ([types.SimpleNamespace(children=[
            types.SimpleNamespace(custom_id=i) for i in ids])] if ids else [])
        self.edits = 0

    async def edit(self, content=None, view=None):
        self.content = content
        self.components = [types.SimpleNamespace(children=[
            types.SimpleNamespace(custom_id=i.custom_id) for i in view.children])]
        self.edits += 1


class Channel(object):
    def __init__(self, name, messages=(), cid=4100):
        self.name = name
        self.id = cid
        self.messages = list(messages)
        self.sent = []

    def history(self, limit=50):
        msgs = list(self.messages)

        async def gen():
            for m in msgs:
                yield m
        return gen()

    async def fetch_message(self, mid):
        for m in self.messages:
            if getattr(m, 'id', None) == mid:
                return m
        raise discord.NotFound(types.SimpleNamespace(status=404, reason='Not Found'),
                               {'message': 'Unknown Message', 'code': 10008})

    async def send(self, content=None, view=None, **kw):
        self.sent.append(content)
        m = Message(ME, content, [i.custom_id for i in view.children] if view else [])
        m.id = 9000 + len(self.sent)
        self.messages.insert(0, m)
        return m


SEE_ROLE = Role(SEE, 2)
TOP = Role('Thornswood', 200)


def guild_with(*channels, roles=None):
    return types.SimpleNamespace(
        id=77, name='Thornswood', roles=[SEE_ROLE, TOP] if roles is None else roles,
        me=types.SimpleNamespace(top_role=TOP,
                                 guild_permissions=types.SimpleNamespace(manage_roles=True)),
        text_channels=list(channels),
        get_channel=lambda cid: next((c for c in channels if c.id == cid), None))


def press(who, guild):
    said = Said()
    run(S.toggle_see_all(types.SimpleNamespace(guild=guild, user=who, response=said)))
    return said.text


panel = S.SeeAllPanel()
yes('B1 the panel is one persistent button, and it goes in #staff-updates by its id',
    [c.custom_id for c in panel.children] == ['thornswood:see-all']
    and panel.timeout is None and S.WATCH_ID == sys.modules['bot_core'].WATCH_ID)
see_src = inspect.getsource(S)
yes('B1 and never by a channel\'s name (#2940)',
    'by_name' not in see_src and "'staff-general'" not in see_src
    and "'staff-updates'" not in see_src)
hook = inspect.getsource(sys.modules['bot_core'])
ready = inspect.getsource(sys.modules['bot_ready'])
yes('B1 the bot registers the button and puts the panel up at its start',
    'add_view(SeeAllPanel())' in hook and 'await ensure_see_all_panel(g)' in ready)
yes('B2 the bot\'s staff ranks are the plan\'s',
    set(S.STAFF_RANKS) == set(B.STAFF))

STAFF_ID = 4100
S.WATCH_ID = STAFF_ID
_scratch = tempfile.mkdtemp()
S.SEE_ALL_POST = os.path.join(_scratch, 'see-all-panel.json')

g = guild_with(Channel('staff-updates'))
gm = Person([Role('Support')])
first = press(gm, g)
yes('B2 a staff member\'s first press gives the role, said only to them',
    SEE_ROLE in gm.roles and first[1] is True and first[0].startswith('On.'))
second = press(gm, g)
yes('B2 a second press takes it back', SEE_ROLE not in gm.roles and second[0].startswith('Off.'))
stranger = Person([Role('Member'), Role('Playtester')])
refused = press(stranger, g)
yes('B2 somebody not on staff gets nothing',
    SEE_ROLE not in stranger.roles and refused[0] == 'This button is for staff.')
norole = Person([Role('Moderator')])
SAID.clear()
missing = press(norole, guild_with(Channel('staff-updates'), roles=[TOP]))
yes('B2 with the role not made yet, nothing is given and the log says why',
    norole.roles[-1].name == 'Moderator' and 'cannot be changed' in missing[0]
    and any('The Discord plan makes the role' in s for s in SAID))

room = Channel('staff-updates')
run(S.ensure_see_all_panel(guild_with(room)))
yes('B3 the panel is posted when it is not there',
    room.sent == [S.SEE_ALL_PANEL] and S.see_all_panel_is_current(room.messages[0]))
with open(S.SEE_ALL_POST, encoding='utf-8') as _f:
    _rec = json.load(_f)
yes('B3 and its message id is written down for this server', _rec == {'77': 9001})
room.messages = [Message(ME, 'a newer alert %d' % n, []) for n in range(60)] + room.messages
run(S.ensure_see_all_panel(guild_with(room)))
yes('B3 a current panel is left alone, however many alerts came after it',
    len(room.sent) == 1 and room.messages[60].edits == 0)
old = Channel('staff-updates', [Message(ME, 'old words', ['thornswood:see-all'])])
old.messages[0].id = 5
with open(S.SEE_ALL_POST, 'w', encoding='utf-8') as _f:
    json.dump({'77': 5}, _f)
run(S.ensure_see_all_panel(guild_with(old)))
yes('B3 a panel with old words is rewritten, not posted again',
    old.sent == [] and old.messages[0].edits == 1
    and old.messages[0].content == S.SEE_ALL_PANEL)
gone = Channel('staff-updates')
run(S.ensure_see_all_panel(guild_with(gone)))
yes('B3 a panel deleted by hand is posted again, and the new id written down',
    gone.sent == [S.SEE_ALL_PANEL] and json.load(open(S.SEE_ALL_POST)) == {'77': 9001})
with open(S.SEE_ALL_POST, 'w', encoding='utf-8') as _f:
    _f.write('{not json')
SAID.clear()
broken = Channel('staff-updates')
run(S.ensure_see_all_panel(guild_with(broken)))
yes('B3 a record that will not read posts nothing and says so',
    broken.sent == [] and any('cannot be read' in s for s in SAID))
SAID.clear()
S.WATCH_ID = 0
run(S.ensure_see_all_panel(guild_with(Channel('staff-general', cid=4200))))
yes('B3 with no staff-channel.txt id nothing is posted anywhere, and the log says so',
    any('staff-channel.txt' in s for s in SAID))
S.WATCH_ID = STAFF_ID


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
            self.flags.pinned = pinned
            self.forum.calls.append('pin')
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
        self.name = 'lawspeakers-saga'
        self.guild = types.SimpleNamespace(me=types.SimpleNamespace(id=ME))
        self.available_tags = [Tag(t) for t in TAGS]
        self.threads = []
        self.archived = []
        self.calls = []
        for i, (name, tags, gone) in enumerate(laws):
            p = Post(500 + i, name, 77, tags, self)
            (self.archived if gone else self.threads).append(p)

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

print('')
print('%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
