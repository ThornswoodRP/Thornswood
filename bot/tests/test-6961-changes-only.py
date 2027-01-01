"""
test-6961-changes-only.py

Issue #6961. A run applies only what the plan changed since the record of
the last run, and leaves everything else as the live server has it, hand
edits included.

Until then every run made the live server the whole plan, because nothing
said what the last run had applied. The run of 26 Nov 2026 that opened the
read channels also put 48 channels and categories back in the plan's order,
took Member's own member-list group away and replaced #general-chat's
permissions, all set by hand since 16 Nov.

What this checks, with the builder imported for real and every guild, role
and channel a stand-in that records what would have been asked of Discord:
  1. plan_state is plain JSON, the same every time, and a plan compared with
     itself has no changes;
  2. a live server that is the plan, and the record the plan: Discord is
     asked nothing and the record is left alone;
  3. hand edits (a role's overwrite on #general-chat, Member's member-list group flipped from
     the plan, two channels swapped) and no plan change: Discord is asked
     nothing, and the run lists all three as kept by hand;
  4. one overwrite the plan changed (a role on #lore): exactly that channel
     is edited, with that role's overwrite and every other one as it was,
     the hand edits stay, and the record moves on to the plan;
  5. -Check says it would change that overwrite, asks nothing, and leaves
     the record;
  6. a channel new to the plan is made and goes under the channel the plan
     has above it, and the hand order in its category stays;
  6b. two channels that swap names (28 Nov 2026: #updates became
     #announcements by hand, and the plan renames #news to #updates): the
     record's news is found under its old name and renamed, keeping its id,
     nothing is made, and the record's updates is not read as the new one;
 6e. the same swap on a server where neither rename is done, #updates
     above #announcements in the plan as on the live sidebar: the old
     #updates becomes #announcements before #news takes its name, both
     keeping their ids (renames_first);
  6f. a role the plan renamed that is there under both names, the new one
     renamed by hand and the old one made again by the bot (Raven Rock, Dec
     2026): the old one goes when nobody holds it, and stays, said, when
     somebody does; there under the old name alone, it is renamed and kept;
  7. a post whose words changed is the only post written;
  8. Discord refusing a change leaves the record where it was;
  9. without a record a run stops before Discord is asked anything, and
     -Record writes one once and never over another;
 10. the audit log's changes read as words.

Never connects to anything.
"""
import os
import sys
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import asyncio
import contextlib
import copy
import importlib.util
import io
import itertools
import json
import shutil
import subprocess
import tempfile
import types
from unittest.mock import patch

PASS = []
FAIL = []


def read_json(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def yes(what, cond):
    (PASS if cond else FAIL).append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what)


SCRIPT = os.path.join(HERE, 'Apply-Discord.py')
spec = importlib.util.spec_from_file_location('apply_discord_6961', SCRIPT)
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)
discord = B.discord
IDS = itertools.count(5000)


class Role(object):
    def __init__(self, guild, name, position, permissions=0, hoist=False, managed=False):
        self.guild = guild
        self.name = name
        self.id = next(IDS)
        self.position = position
        self.permissions = discord.Permissions(permissions)
        self.hoist = hoist
        self.managed = managed
        self.members = []

    def __hash__(self):
        return hash(self.id)

    def __eq__(self, other):
        return getattr(other, 'id', None) == self.id

    async def edit(self, **kw):
        self.guild.calls.append(('role.edit', self.name, kw))
        if 'hoist' in kw:
            self.hoist = kw['hoist']
        if 'permissions' in kw:
            self.permissions = kw['permissions']
        if 'name' in kw:
            self.name = kw['name']

    async def delete(self, **kw):
        self.guild.calls.append(('role.delete', self.name, kw))
        self.guild.roles.remove(self)


class Member(object):
    def __init__(self, role):
        self.id = 424242
        self.name = 'Thornswood'
        self.roles = [role]
        self.top_role = role
        self.bot = True

    def __hash__(self):
        return hash(self.id)

    def __eq__(self, other):
        return getattr(other, 'id', None) == self.id


class Channel(object):
    def __init__(self, guild, name, kind, category=None, topic=None, ow=None):
        self.guild = guild
        self.name = name
        self.kind = kind
        self.category = category
        self.topic = topic
        self.ow = dict(ow or {})
        self.id = next(IDS)
        self.position = self.id
        self.channels = []
        # A forum's posts, for the index every run keeps (#7535, #9736).
        self.threads = []
        self.available_tags = []

    def archived_threads(self, limit=None):
        async def none():
            return
            yield
        return none()

    async def create_thread(self, **kw):
        self.guild.calls.append(('create_thread', self.name, kw))
        raise AssertionError('the stand-in server already has every index post')

    @property
    def type(self):
        if self.kind == 'voice':
            return discord.ChannelType.voice
        return discord.ChannelType.text

    @property
    def overwrites(self):
        return dict(self.ow)

    @property
    def mention(self):
        return '<#%d>' % self.id

    async def edit(self, **kw):
        self.guild.calls.append(('edit', self.name, kw))
        if self.guild.refuse:
            raise discord.HTTPException(types.SimpleNamespace(status=403, reason='Forbidden'),
                                        'Missing Permissions')
        if 'overwrites' in kw:
            self.ow = dict(kw['overwrites'])
        if 'topic' in kw:
            self.topic = kw['topic']
        if 'name' in kw:
            self.name = kw['name']
        if 'category' in kw:
            self.category = kw['category']


class Guild(object):
    def __init__(self):
        self.id = 1
        self.name = 'Thornswood stand-in'
        self.calls = []
        self.refuse = False
        self.roles = []
        self.categories = []
        self.channels = []
        self.default_role = Role(self, '@everyone', 0, B.PLAIN.value)
        self._state = types.SimpleNamespace(http=types.SimpleNamespace(
            bulk_channel_update=self._positions))

    async def _positions(self, guild_id, payload, reason=None):
        self.calls.append(('positions', None, payload))
        at = dict((p['id'], p['position']) for p in payload)
        for ch in self.channels + self.categories:
            if ch.id in at:
                ch.position = at[ch.id]

    async def create_text_channel(self, name, **kw):
        self.calls.append(('create_text_channel', name, kw))
        ch = Channel(self, name, 'text', category=kw.get('category'),
                     topic=kw.get('topic'), ow=kw.get('overwrites'))
        self.channels.append(ch)
        return ch

    def get_channel(self, cid):
        return next((c for c in self.channels if c.id == cid), None)

    async def onboarding(self):
        return types.SimpleNamespace(enabled=False, default_channel_ids=[])

    async def welcome_screen(self):
        return types.SimpleNamespace(welcome_channels=[])


async def _no_guide(guild):
    return {}
B.read_server_guide = _no_guide


def live_server():
    """A live server that is the plan exactly, made from plan_state."""
    g = Guild()
    state = B.plan_state()
    names = [n for n, _c, _h, _p in B.ROLES]
    top = Role(g, 'Thornswood', len(names) + 2, managed=True)
    g.roles.append(top)
    for i, (n, _c, h, p) in enumerate(B.ROLES):
        g.roles.append(Role(g, n, len(names) + 1 - i, p.value, h))
    g.roles.append(g.default_role)
    g.me = Member(top)

    def ows(pairs):
        out = {}
        for name, (a, d) in pairs.items():
            t = B._target(g, name)
            if t is not None:
                out[t] = discord.PermissionOverwrite.from_pair(discord.Permissions(a),
                                                               discord.Permissions(d))
        return out
    for catname, specs in B.PLAN:
        cat = None
        if catname:
            cat = Channel(g, catname, 'category', ow=ows(state['places'][catname]['overwrites']))
            g.categories.append(cat)
        for s in specs:
            if not s.get('make', True):
                continue
            key = B.place_key(catname, s)
            ch = Channel(g, B._place_name(key), s['kind'], category=cat,
                         ow=ows(state['places'][key]['overwrites']))
            g.channels.append(ch)
    # Topics last, so a topic's mention of a channel finds it.
    for catname, specs in B.PLAN:
        for s in specs:
            if s.get('make', True) and s['kind'] != 'voice':
                named(g, B._place_name(B.place_key(catname, s)), catname).topic = B.topic_text(g, s)
    # Every index post as the last run left it, so a run with nothing to do
    # finds it right (#9736: a run of the plan's changes keeps it).
    for catname, specs in B.PLAN:
        for s in specs:
            if s.get('index') and s.get('make', True):
                forum = named(g, B._place_name(B.place_key(catname, s)), catname)
                forum.threads.append(IndexPost(forum, s['index']))
    return g, state


class Said(object):
    def __init__(self, post, author_id, content):
        self.post = post
        self.author = types.SimpleNamespace(id=author_id)
        self.content = content

    async def edit(self, **kw):
        self.post.forum.guild.calls.append(('index.edit', self.post.name, kw))
        self.content = kw.get('content', self.content)


class IndexPost(object):
    """A forum's index post as a run left it: the bot's, pinned, its words
       law_index_text of a forum with no other post (#7535)."""
    def __init__(self, forum, title):
        self.forum = forum
        self.id = next(IDS)
        self.name = title
        self.owner_id = forum.guild.me.id
        self.applied_tags = []
        self.archived = False
        self.flags = types.SimpleNamespace(pinned=True)
        self.msgs = [Said(self, self.owner_id, c) for c in B.law_index_text(title, [], [], skip=self.id)]

    def history(self, limit=None, oldest_first=True):
        msgs = list(self.msgs)

        async def gen():
            for m in msgs:
                yield m
        return gen()

    async def edit(self, **kw):
        self.forum.guild.calls.append(('index.post.edit', self.name, kw))

    async def send(self, content):
        self.forum.guild.calls.append(('index.send', self.name, content))


def named(g, name, cat):
    return next(c for c in g.channels if c.name == name
                and getattr(c.category, 'name', None) == cat)


TMP = tempfile.mkdtemp(prefix='ts-6961-')
RECORD = os.path.join(TMP, 'discord-applied.json')


def run(g, old, check=False, keep_record=False):
    B.CHECK = check
    B.PRUNE = False
    B.WHOLE = False
    B.ROLES_ONLY = False
    B.ONLY = []
    B.AUDIT = False
    B.GIVE = []
    B.GUILD = ''
    B.OLD = old
    B.RECORD = RECORD
    B.completed = False
    B.client = types.SimpleNamespace(guilds=[g], get_guild=lambda _i: g, close=_close,
                                     user=types.SimpleNamespace(id=g.me.id))
    del B.made[:]
    del B.kept[:]
    del B.failed[:]
    g.calls = []
    if not keep_record and os.path.exists(RECORD):
        os.remove(RECORD)
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        asyncio.run(B.on_ready())
    return buf.getvalue()


async def _close():
    pass


try:
    # ---- 1 ----------------------------------------------------------------
    s1 = B.plan_state()
    s2 = B.plan_state()
    yes('plan_state is plain JSON', json.loads(json.dumps(s1)) == s1)
    yes('plan_state is the same every time', s1 == s2)
    yes('a plan compared with itself has no changes', B.plan_changes(s1, s2) == [])

    # ---- 2 ----------------------------------------------------------------
    g, state = live_server()
    out = run(g, copy.deepcopy(state))
    yes('the plan unchanged and the live server the plan: Discord is asked nothing',
        g.calls == [])
    yes('  it says the plan has not changed', 'has not changed' in out)
    yes('  and lists no hand edit', 'set by hand' not in out)
    yes('  and the record is left alone', not os.path.exists(RECORD))

    # ---- 3 ----------------------------------------------------------------
    g, state = live_server()
    gc = named(g, 'general-chat', 'Out of Character')
    member = next(r for r in g.roles if r.name == 'Member')
    gc.ow[member] = discord.PermissionOverwrite(view_channel=True, send_messages=True)
    member.hoist = not member.hoist
    hand_hoist = member.hoist
    a, b = [c for c in g.channels if getattr(c.category, 'name', None) == 'Out of Character'
            and c.kind != 'voice'][:2]
    a.position, b.position = b.position, a.position
    out = run(g, copy.deepcopy(state))
    yes('hand edits and no plan change: Discord is asked nothing', g.calls == [])
    yes('  the hand overwrite on #general-chat is listed as kept',
        '#general-chat, Member' in out)
    yes('  Member\'s member-list group set by hand is listed as kept',
        'role Member %s in its own member-list group' % ('shows' if hand_hoist else 'does not show')
        in out)
    yes('  the hand order is listed as kept', 'an order of their own' in out)

    # ---- 4 ----------------------------------------------------------------
    old = copy.deepcopy(state)
    del old['places']['Roleplay Guide/lore']['overwrites']['Lead Dev']
    lore = named(g, 'lore', 'Roleplay Guide')
    lead_dev = next(r for r in g.roles if r.name == 'Lead Dev')
    del lore.ow[lead_dev]
    before = dict(lore.ow)
    B.COMMIT = 'a' * 40
    receipt = os.path.join(TMP, 'applied-plan.json')
    out = run(g, old)
    yes('a changed live plan leaves its full revision and UTC time (#9798)',
        os.path.isfile(receipt) and read_json(receipt)['commit'] == B.COMMIT
        and read_json(receipt)['deployedUtc'].endswith('Z'))
    edits = [c for c in g.calls]
    yes('one overwrite the plan changed: only #lore is asked for',
        [(c[0], c[1]) for c in edits] == [('edit', 'lore')])
    got = edits[0][2]['overwrites'] if edits else {}
    yes('  with that role\'s overwrite as the plan has it',
        lead_dev in got and [v.value for v in got[lead_dev].pair()]
        == state['places']['Roleplay Guide/lore']['overwrites']['Lead Dev'])
    yes('  and every other overwrite on it as it was',
        dict((k, v) for k, v in got.items() if k != lead_dev) == before)
    yes('  it says what it changed, in words', 'access    #lore, Lead Dev allows' in out
        or '#lore, Lead Dev allows' in out)
    yes('  the hand overwrite on #general-chat stays', member in gc.ow)
    yes('  Member\'s member-list group stays as set by hand', member.hoist is hand_hoist)
    yes('  the record moves on to the plan', os.path.exists(RECORD)
        and all(read_json(RECORD)[k] == state[k] for k in B.STATE_PARTS))

    # ---- 5 ----------------------------------------------------------------
    del lore.ow[lead_dev]
    B.COMMIT = 'b' * 40
    out = run(g, old, check=True)
    yes('a check cannot advance the live receipt', read_json(receipt)['commit'] == 'a' * 40)
    B.COMMIT = ''
    yes('-Check asks nothing', g.calls == [])
    yes('  and says it would change that overwrite', 'would change' in out and '#lore, Lead Dev' in out)
    yes('  and leaves the record', not os.path.exists(RECORD))

    # ---- 6 ----------------------------------------------------------------
    g, state = live_server()
    tq = named(g, 'travelers-questions', 'Start Here')
    g.channels.remove(tq)
    ooc = [c for c in g.channels if getattr(c.category, 'name', None) == 'Start Here'
           and c.kind != 'voice']
    ooc[-1].position, ooc[-2].position = ooc[-2].position, ooc[-1].position
    hand = [c.name for c in sorted(ooc, key=lambda c: (c.position, c.id))]
    old = copy.deepcopy(state)
    del old['places']['Start Here/travelers-questions']
    old['order']['Start Here'].remove('travelers-questions')
    run(g, old)
    made = [c for c in g.calls if c[0] == 'create_text_channel']
    yes('a channel new to the plan is made', [c[1] for c in made] == ['travelers-questions'])
    now = [c.name for c in sorted((c for c in g.channels
                                   if getattr(c.category, 'name', None) == 'Start Here'
                                   and c.kind != 'voice'), key=lambda c: (c.position, c.id))]
    plan = state['order']['Start Here']
    above = plan[plan.index('travelers-questions') - 1]
    yes('  it goes straight under the channel the plan has above it',
        now.index('travelers-questions') == now.index(above) + 1)
    yes('  and the hand order of the rest stays',
        [n for n in now if n != 'travelers-questions'] == hand)
    yes('  nothing else is edited', [c for c in g.calls if c[0] == 'edit'] == [])

    # ---- 6b ---------------------------------------------------------------
    g, state = live_server()
    rel = named(g, 'updates', 'Information')
    rel.name = 'news'
    rel_id = rel.id
    ann = named(g, 'announcements', 'Information')
    old = copy.deepcopy(state)
    old['places']['Information/news'] = old['places'].pop('Information/updates')
    old['places']['Information/updates'] = dict(
        old['places'].pop('Information/announcements'),
        topic="Restarts and outages. Check here before asking why you can't connect.")
    old['order']['Information'] = ['news', 'updates', 'faq']
    out = run(g, old)
    yes('6b the plan renaming #news to #updates is said as a rename',
        '#Information/updates is #Information/news renamed' in out
        and 'Information/news left the plan' not in out)
    yes('6b #news is renamed #updates in place, keeping its id, and nothing is made',
        named(g, 'updates', 'Information').id == rel_id
        and not any(c[0] == 'create_text_channel' for c in g.calls))
    yes('6b #announcements, the old #updates renamed by hand, keeps its id and is not renamed',
        named(g, 'announcements', 'Information') is ann
        and not any(c[0] == 'edit' and c[1] == 'announcements' and 'name' in c[2]
                    for c in g.calls))
    yes('6b the record moves on to the plan', os.path.exists(RECORD)
        and read_json(RECORD)['places'].get('Information/news') is None)
    g, state = live_server()
    named(g, 'updates', 'Information').name = 'news'
    out = run(g, old, check=True)
    yes('6b -Check says it would rename #news and renames nothing',
        'would move' in out and '#news in Information becomes #updates' in out
        and not any(c[0] == 'edit' for c in g.calls))

    # ---- 6f ---------------------------------------------------------------
    NEW_SEAT, OLD_SEAT = 'Councilor of Raven Rock', 'Jarl of Raven Rock'

    def seat_renamed(both):
        g, state = live_server()
        before = json.loads(json.dumps(state).replace(NEW_SEAT, OLD_SEAT))
        seat = next(r for r in g.roles if r.name == NEW_SEAT)
        if both:
            extra = Role(g, OLD_SEAT, 1, hoist=True)
            g.roles.insert(-1, extra)
        else:
            extra = None
            seat.name = OLD_SEAT
        return g, before, seat, extra

    def role_calls(g):
        return [(c[0], c[1]) for c in g.calls if c[0].startswith('role.')]

    g, before, seat, extra = seat_renamed(True)
    out = run(g, before, check=True)
    yes('6f -Check says it would remove the old one, and removes nothing',
        'would remove' in out and OLD_SEAT in out and extra in g.roles and role_calls(g) == [])
    run(g, before)
    yes('6f the old one goes, and it is all that is asked of the roles',
        role_calls(g) == [('role.delete', OLD_SEAT)] and seat in g.roles and os.path.exists(RECORD))
    g, before, seat, extra = seat_renamed(True)
    extra.members = ['somebody']
    out = run(g, before)
    yes('6f while somebody holds the old one it stays, the run says so and the record waits',
        extra in g.roles and 'held by 1' in out and not os.path.exists(RECORD))
    g, before, seat, extra = seat_renamed(False)
    run(g, before)
    yes('6f there under the old name alone, it is renamed and never removed',
        seat in g.roles and seat.name == NEW_SEAT and not any(c[0] == 'role.delete' for c in g.calls))

    # ---- 6e ---------------------------------------------------------------
    g, state = live_server()
    rel = named(g, 'updates', 'Information')
    rel.name = 'news'
    ann = named(g, 'announcements', 'Information')
    ann.name = 'updates'
    out = run(g, old)
    yes('6e with neither rename done, the old #updates becomes #announcements, keeping its id',
        named(g, 'announcements', 'Information') is ann
        and '#updates in Information becomes #announcements in Information' in out)
    yes('6e and #news becomes #updates, keeping its id, and nothing is made',
        named(g, 'updates', 'Information') is rel
        and not any(c[0] == 'create_text_channel' for c in g.calls))
    yes('6e the plan lists #updates above #announcements, as the live sidebar does',
        [s['name'] for s in dict(B.PLAN)['Information']][:2] == ['updates', 'announcements'])

    # ---- 6d ---------------------------------------------------------------
    # A channel the plan moved to another category since the record (28 Nov
    # 2026: #welcome-travelers from Out of Character to Start Here, by hand
    # first): moved, keeping its id, never made a second time.
    g, state = live_server()
    wt = named(g, 'welcome-travelers', 'Start Here')
    wt.category = next(c for c in g.categories if c.name == 'Out of Character')
    old = copy.deepcopy(state)
    old['places']['Out of Character/welcome-travelers'] = old['places'].pop('Start Here/welcome-travelers')
    old['order']['Start Here'].remove('welcome-travelers')
    old['order']['Out of Character'].insert(0, 'welcome-travelers')
    run(g, old)
    yes('6d a channel the plan moved is moved, keeping its id, and nothing is made',
        named(g, 'welcome-travelers', 'Start Here') is wt
        and not any(c[0] == 'create_text_channel' for c in g.calls))

    # ---- 6c ---------------------------------------------------------------
    g, state = live_server()
    side = B.live_sidebar(g)
    gen = named(g, 'general-chat', 'Out of Character')
    cats = [l for l in side if not l.startswith('  ')]
    yes('6c the audit lists the live sidebar: every category in its order, each with its id',
        [c.split('  ')[0] for c in cats] == [c.name for c in sorted(g.categories, key=lambda c: (c.position, c.id))]
        and all(c.endswith('  %d' % k.id) for c, k in zip(cats, sorted(g.categories, key=lambda c: (c.position, c.id)))))
    yes('6c  and every channel under its category, with its id',
        ('  #general-chat  %d' % gen.id) in side
        and side.index('  #general-chat  %d' % gen.id) > side.index('Out of Character  %d' % gen.category.id)
        and len(side) == len(g.categories) + len(g.channels))
    with open(SCRIPT, encoding='utf-8') as f:
        src = f.read()
    yes('6c  and the audit prints it', 'for w in live_sidebar(guild):' in src)

    # ---- 7 ----------------------------------------------------------------
    g, state = live_server()
    old = copy.deepcopy(state)
    old['posts']['LORE']['words'] = 'older words'
    out = run(g, old, check=True)
    yes('a post whose words changed is the only one said', out.count('would write') == 1
        and 'would write  #lore' in out.replace('would write #lore', 'would write  #lore'))

    # A person removed a channel. A new post cannot reach it, but its
    # absence is no reason to recreate the channel or block unrelated work.
    B.COMMIT = 'd' * 40
    previous = read_json(receipt)
    g.channels.remove(named(g, 'lore', 'Roleplay Guide'))
    out = run(g, old)
    yes('a missing destination leaves the changed post pending and the channel removed',
        any('LORE' in error for error in B.failed) and not g.calls
        and not os.path.exists(RECORD) and read_json(receipt) == previous)
    old = copy.deepcopy(state)
    del old['places']['Roleplay Guide/factions']['overwrites']['Lead Dev']
    factions = named(g, 'factions', 'Roleplay Guide')
    del factions.ow[next(r for r in g.roles if r.name == 'Lead Dev')]
    out = run(g, old)
    yes('an unchanged missing channel does not hold up a different edit',
        not B.failed and [call[:2] for call in g.calls] == [('edit', 'factions')]
        and B.plan_channel(g, 'LORE') is None and read_json(receipt)['commit'] == B.COMMIT)

    # #9798. Stop between the two atomic replacements. A retry from
    # another checkout must never credit that checkout for an earlier edit.
    def refuse_replace(target):
        replace = os.replace

        def attempt(src, dst):
            if dst == target:
                raise OSError('fixture refused the replacement')
            return replace(src, dst)
        return patch.object(os, 'replace', attempt)

    g, state = live_server()
    old = copy.deepcopy(state)
    del old['places']['Roleplay Guide/lore']['overwrites']['Lead Dev']
    lore = named(g, 'lore', 'Roleplay Guide')
    del lore.ow[next(r for r in g.roles if r.name == 'Lead Dev')]
    B.write_record(RECORD, old)
    old = read_json(RECORD)
    previous = {'commit': B.COMMIT, 'deployedUtc': '2025-10-12T12:34:56Z'}
    with open(receipt, 'w', encoding='utf-8') as f:
        json.dump(previous, f)
    B.COMMIT = 'e' * 40
    with refuse_replace(RECORD):
        run(g, old, keep_record=True)
    yes('a failed record replacement advances neither the baseline nor the live receipt',
        not B.completed and read_json(RECORD) == old and read_json(receipt) == previous)
    with refuse_replace(receipt):
        run(g, old, keep_record=True)
    applied = read_json(RECORD)
    yes('an interrupted receipt write retains the completed edit and its application time',
        not B.completed and applied.get('commit') == B.COMMIT and applied.get('deployedUtc')
        and applied['places'] == state['places'] and read_json(receipt) == previous)
    B.COMMIT = 'f' * 40
    run(g, applied, check=True, keep_record=True)
    yes('checking the plan cannot repair or advance an interrupted receipt',
        not g.calls and read_json(receipt) == previous)
    run(g, applied, keep_record=True)
    yes('a real retry restores the original revision and time without repeating any edit',
        B.completed and not B.failed and not g.calls and read_json(RECORD) == applied
        and read_json(receipt) == {'commit': 'e' * 40, 'deployedUtc': applied.get('deployedUtc')})
    newer = {'commit': B.COMMIT, 'deployedUtc': '2099-10-12T12:34:56Z'}
    with open(receipt, 'w', encoding='utf-8') as f:
        json.dump(newer, f)
    run(g, applied, keep_record=True)
    yes('a stale retry leaves a newer successful application alone',
        not g.calls and read_json(receipt) == newer)
    B.COMMIT = ''

    # ---- 8 ----------------------------------------------------------------
    g, state = live_server()
    old = copy.deepcopy(state)
    del old['places']['Roleplay Guide/lore']['overwrites']['Lead Dev']
    lore = named(g, 'lore', 'Roleplay Guide')
    del lore.ow[next(r for r in g.roles if r.name == 'Lead Dev')]
    g.refuse = True
    out = run(g, old)
    yes('Discord refusing a change leaves the record where it was',
        not os.path.exists(RECORD) and 'was not moved on' in out)
    del B.failed[:]

    # ---- 9 ----------------------------------------------------------------
    env = dict(os.environ, DISCORD_TOKEN='', DISCORD_RECORD=RECORD, PYTHONIOENCODING='utf-8')
    for k in ('DISCORD_AUDIT', 'DISCORD_WHOLE', 'DISCORD_ONLY', 'DISCORD_GIVE', 'DISCORD_RECORD_NOW',
              'DISCORD_ROLES_ONLY', 'DISCORD_CHECK'):
        env.pop(k, None)
    if os.path.exists(RECORD):
        os.remove(RECORD)
    p = subprocess.run([sys.executable, SCRIPT], env=env, capture_output=True, text=True,
                       encoding='utf-8')
    yes('without a record a run stops before Discord is asked',
        p.returncode != 0 and 'There is no record' in p.stderr)
    p = subprocess.run([sys.executable, SCRIPT], env=dict(env, DISCORD_RECORD=''),
                       capture_output=True, text=True, encoding='utf-8')
    yes('  and without a record path too', p.returncode != 0 and 'No record' in p.stderr)
    p = subprocess.run([sys.executable, SCRIPT], env=dict(env, DISCORD_RECORD_NOW='1',
                                                          DISCORD_COMMIT='c' * 40),
                       capture_output=True, text=True, encoding='utf-8')
    rec = read_json(RECORD) if os.path.exists(RECORD) else {}
    yes('-Record writes this plan as the record',
        p.returncode == 0 and all(rec.get(k) == s1[k] for k in B.STATE_PARTS)
        and rec.get('commit') == 'c' * 40 and 'deployedUtc' not in rec)
    os.remove(receipt)
    run(live_server()[0], rec, keep_record=True)
    yes('a later unchanged run cannot turn a record-only snapshot into a live receipt',
        B.completed and not B.failed and not os.path.exists(receipt))
    p = subprocess.run([sys.executable, SCRIPT], env=dict(env, DISCORD_RECORD_NOW='1'),
                       capture_output=True, text=True, encoding='utf-8')
    yes('  and never over a record already there',
        p.returncode != 0 and 'already' in p.stderr)

    # ---- 10 ---------------------------------------------------------------
    before = [('allow', discord.Permissions(view_channel=True)), ('position', 4)]
    after = [('allow', discord.Permissions(view_channel=True, send_messages=True)),
             ('position', 9)]
    words = B.change_words(before, after)
    yes('the audit log says a change as words',
        'allow +send_messages' in words and 'position 4 -> 9' in words)

    # ---- 11 (#8128) ---------------------------------------------------------
    # Who deleted a forum post: the bot's record of a post somebody else
    # deleted stays, so the audit names each deletion, the bot's and a
    # person's, with the post's name and its forum, over all 45 days.
    import datetime as _dt
    asked = {}

    class _Log(object):
        def audit_logs(self, **kw):
            asked.update(kw)

            async def rows():
                for who, is_bot, name in (('Thornswood', True, 'Ring the bell'),
                                          ('staffer', False, 'Light the beacon')):
                    yield types.SimpleNamespace(
                        user=types.SimpleNamespace(name=who, bot=is_bot),
                        target=types.SimpleNamespace(id=77), reason=None,
                        created_at=_dt.datetime(2026, 11, 20, 18, 5, tzinfo=_dt.timezone.utc),
                        changes=types.SimpleNamespace(before=types.SimpleNamespace(
                            name=name, parent_id=900)))
            return rows()

    g = _Log()
    g.channels = [types.SimpleNamespace(id=900, name='test-tasks')]
    got = asyncio.run(B.thread_delete_lines(g))
    yes('the audit names every deleted forum post, who deleted it and its forum',
        got == ['2026-11-20 18:05 UTC  Thornswood (bot)  deleted "Ring the bell" in #test-tasks',
                '2026-11-20 18:05 UTC  staffer  deleted "Light the beacon" in #test-tasks'])
    yes('  asked for thread deletions only, over the 45 days Discord keeps',
        asked.get('action') == discord.AuditLogAction.thread_delete
        and B.THREAD_LOG_DAYS == 45
        and (discord.utils.utcnow() - asked['after']).days in (44, 45))
finally:
    shutil.rmtree(TMP, ignore_errors=True)

print('')
print('%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
