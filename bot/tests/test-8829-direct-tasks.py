"""
test-8829-direct-tasks.py

  python .\\bot\\tests\\test-8829-direct-tasks.py

Issue #8829. A person can start a post in #test-tasks or #dev-test-tasks with
Discord's own editor, which checks none of what /test-queue needs, and nothing
told them why the queue left it out. On a stand-in forum this holds:

  1. what is missing is said, all of it at once, on both servers;
  2. one note a post: not again on the next pass, nor after a stop between the
     send and the record, and the same note changes when the post does;
  3. the note says ready exactly when /test-queue lists the post;
  4. the bot's own posts, another bot's, closed ones and words Discord holds
     back get no note, and nobody is pinged;
  5. a note somebody took off stays off, a refusal on one post does not stop
     the others, and the record holds no post that is gone.

Exit code 0 when everything passes, 1 when anything fails, 0 with a SKIP line
when discord.py is not installed.
"""
import os
import sys
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import asyncio
import tempfile
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

try:
    import discord
except ImportError:
    print('SKIP  discord.py is not installed')
    sys.exit(0)
scratch = tempfile.TemporaryDirectory()
os.environ['THORNSWOOD_BOT_DATA'] = scratch.name
os.environ.setdefault('DISCORD_TOKEN', 'not-a-real-token')
os.environ.pop('GITHUB_TOKEN', None)
os.environ['GITHUB_TOKEN_FILE'] = ''
import harness_bot  # noqa: E402
bot = harness_bot.whole()

passed = failed = 0


def yes(what, ok):
    global passed, failed
    if ok:
        passed += 1
        print('PASS ', what)
    else:
        failed += 1
        print('FAIL ', what)


ME, PERSON = 50, 51
GOOD = 'Test filters: area=In-Game | race=Any | profession=Any | half=Any | class=Any | hold=Any\nOpen the door.'
logged = []
bot.log = lambda *a: logged.append(' '.join(str(x) for x in a))


def refusal(kind, status, code):
    return kind(SimpleNamespace(status=status, reason='no'), {'code': code, 'message': 'no'})


class Post:
    def __init__(self, tid, tags, body, owner=PERSON, author_bot=False, archived=False, locked=False):
        self.id, self.name, self.owner_id = tid, 'A task', owner
        self.applied_tags = [SimpleNamespace(name=t) for t in tags]
        self.archived, self.locked = archived, locked
        self.flags, self.message_count = SimpleNamespace(pinned=False), 1
        self.starter = SimpleNamespace(id=tid, content=body, embeds=[], reactions=[], pinned=False,
                                       author=SimpleNamespace(id=owner, bot=author_bot))
        self.notes, self.sends, self.edits, self.refuse = [], [], [], None

    async def fetch_message(self, mid):
        if self.refuse:
            raise self.refuse
        return self.starter

    async def history(self, **kw):
        for m in list(self.notes):
            yield m

    async def send(self, words, **kw):
        note = SimpleNamespace(id=self.id * 10 + len(self.sends), content=words,
                               author=SimpleNamespace(id=ME, bot=True))
        self.notes.append(note)
        self.sends.append((words, kw))
        return note

    def get_partial_message(self, mid):
        async def edit(content, **kw):
            found = [n for n in self.notes if n.id == mid]
            if not found:
                raise refusal(discord.NotFound, 404, 10008)
            found[0].content = content
            self.edits.append((content, kw))
        return SimpleNamespace(edit=edit)

    def tag(self, *names):
        self.applied_tags = [SimpleNamespace(name=t) for t in names]


def forum(posts):
    return SimpleNamespace(id=1000, name=bot.TASKS_NAME, type=discord.ChannelType.forum, threads=posts,
                           permissions_for=Mock(return_value=discord.Permissions(
                               view_channel=True, read_message_history=True)))


def once(posts, rec, server='Main'):
    return asyncio.run(bot.direct_tasks_once([(server, forum(posts))], rec, ME))


def listed(post):
    """Whether /test-queue lists the post."""
    guild = SimpleNamespace(id=1, me=SimpleNamespace(id=ME), channels=[forum([post])], get_channel=lambda c: None)
    asked = SimpleNamespace(guild=guild, user=Mock(spec=discord.Member),
                            response=SimpleNamespace(defer=AsyncMock(), send_message=AsyncMock()),
                            followup=SimpleNamespace(send=AsyncMock()))
    asyncio.run(bot.test_queue_cmd.callback(asked))
    return '<#%d>' % post.id in asked.followup.send.await_args.args[0]


# ---- 1. what is said ------------------------------------------------------
for server, other in (('Main', 'Dev'), ('Dev', 'Main')):
    p = Post(100, [other], 'Open the door.')
    once([p], {}, server)
    said = p.sends[0][0] if p.sends else ''
    yes('%s: a post with the wrong tag and no filters is told all of it in one note' % server,
        len(p.sends) == 1 and 'Add the %s tag.' % server in said and 'Take off the %s tag.' % other in said
        and 'Add one area tag: Launcher, Installer, Discord, Website or In-Game.' in said
        and '`Test filters: area=In-Game | race=Any | profession=Any | half=Any | class=Any | hold=Any`' in said)
p = Post(101, ['Main', 'Website'], 'Open the page.')
once([p], {})
line = p.sends[0][0].split('`')[1]
yes('the line it gives has the post\'s own area, and is one the queue takes',
    bot.bound_filters(line) == ('Website', 'Any', 'Any', 'Any', 'Any', 'Any'))
p = Post(102, ['Main', 'In-Game', 'Website'], GOOD)
once([p], {})
yes('two area tags: keep only one', 'Keep only one area tag' in p.sends[0][0] and 'Test filters' not in p.sends[0][0])
p = Post(103, ['Main', 'Website'], GOOD)
once([p], {})
yes('a line and a tag that differ are both named',
    'The area tag is Website and the Test filters line says In-Game.' in p.sends[0][0])
p = Post(104, ['Main', 'In-Game'], GOOD.replace(' | hold=Any', ''))
once([p], {})
yes('a line with a field left out says which fields it takes', 'class= and hold= in that order' in p.sends[0][0])
yes('every note fits a Discord message', all(
    len(bot.direct_note(bot.direct_tag_problems(['Dev', 'Main', 'Website', 'In-Game'], 'Main')
                        + bot.direct_body_problems(b, []))) < 2000 for b in ('x', GOOD, 'Test filters: x')))

# ---- 2. one note ----------------------------------------------------------
p, rec = Post(200, ['Main'], GOOD), {}
once([p], rec)
again = once([p], rec)
yes('the next pass says nothing again', again == 0 and len(p.sends) == 1 and not p.edits)
yes('the record is on disk, and names nobody',
    bot._state_read(bot.DIRECT_STATE) == rec and str(PERSON) not in str(rec))
once([p], {})
yes('nor does one after a stop before the record was written', len(p.sends) == 1)
p.tag('Main', 'In-Game', 'Website')
once([p], rec)
yes('when what is missing changes, the same note changes',
    len(p.sends) == 1 and len(p.edits) == 1 and 'Keep only one area tag' in p.notes[0].content)
p.tag('Main', 'In-Game')
once([p], rec)
yes('  and when the post is right it says so', p.notes[0].content == bot.DIRECT_READY and len(p.sends) == 1)
p.starter.content = 'No line any more.'
once([p], rec)
yes('  and says it again if the post is broken later', p.notes[0].content.startswith(bot.DIRECT_HEAD))

# ---- 3. the queue agrees ----------------------------------------------------
cases = [(tags, body) for tags in (['Main', 'In-Game'], ['Main'], ['In-Game'], ['Main', 'Website'],
                                   ['Main', 'Dev', 'In-Game'], ['Main', 'In-Game', 'Discord'])
         for body in (GOOD, 'Open the door.', GOOD.replace('race=Any', 'race='), GOOD + '\n' + GOOD)]
wrong = []
for k, (tags, body) in enumerate(cases):
    p = Post(300 + k, tags, body)
    once([p], {})
    if listed(p) == bool(p.sends):
        wrong.append((tags, body))
yes('of %d posts, the queue lists exactly those with no note' % len(cases), not wrong)
yes('  and a post that was right from the start gets none', listed(Post(390, ['Main', 'In-Game'], GOOD)))

# ---- 4. who gets none ---------------------------------------------------------
quiet = [Post(400, ['Main'], 'x', owner=ME), Post(401, ['Main'], 'x', author_bot=True),
         Post(402, ['Main'], 'x', archived=True), Post(403, ['Main'], 'x', locked=True),
         Post(404, ['Main', 'In-Game'], '')]
once(quiet, {})
yes('the bot\'s own, another bot\'s, archived, locked and unreadable posts get no note',
    not any(p.sends for p in quiet))
p = Post(405, ['Main'], '')
once([p], {})
yes('words Discord holds back are not called missing, though a missing tag is',
    'Add one area tag' in p.sends[0][0] and 'Test filters' not in p.sends[0][0])
p, rec = Post(406, ['Main'], GOOD), {}
once([p], rec)
p.tag('Main', 'In-Game')
once([p], rec)
yes('neither a note nor a change to one can ping',
    all(kw['allowed_mentions'].to_dict() == {'parse': []} for _, kw in p.sends + p.edits) and len(p.edits) == 1)

# ---- 5. what goes wrong -----------------------------------------------------------
p, rec = Post(500, ['Main'], GOOD), {}
once([p], rec)
p.notes.clear()
p.tag('Main', 'In-Game', 'Website')
once([p], rec)
once([p], rec)
yes('a note somebody took off is not put back', len(p.sends) == 1 and not p.notes)
bad, good = Post(501, ['Main'], GOOD), Post(502, ['Main'], GOOD)
bad.refuse = refusal(discord.Forbidden, 403, 50001)
logged.clear()
rec = {}
once([bad, good], rec)
yes('a refusal on one post is logged and the next still gets its note',
    len(good.sends) == 1 and any('501' in line and '403' in line for line in logged))
empty, good = Post(503, ['Main'], GOOD), Post(504, ['Main'], GOOD)
empty.refuse = refusal(discord.NotFound, 404, 10008)
logged.clear()
once([empty, good], {})
yes('a post whose first message was deleted is passed over with no line in the log (#10707)',
    not empty.sends and len(good.sends) == 1 and not logged)
once([bad], rec)
yes('a post that is gone leaves the record', rec == {} and bot._state_read(bot.DIRECT_STATE) == {})

print('\n%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
