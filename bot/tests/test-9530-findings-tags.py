"""
test-9530-findings-tags.py

#test-findings takes a post with the tags it offers (#9530).

In Playtest 14 a tester could not post in #test-findings for a while because
of its tags. The forum's tags were set by hand in Discord and the plan named
none of them, so no run of Apply-Discord.py could see or put right a tag list
that left a tester nothing to post with. The plan now gives #test-findings
the five area tags, open to everyone, and keep_forum_tags holds the live
forum to that: a missing area tag is added, a moderators-only one is opened,
and every other tag, its id and the forum's require setting stay.

Apply-Discord.py is imported for real, under another name so its __main__
block never runs. The forum is a stand-in. Never connects to anything.

  P1  the plan gives #test-findings exactly the five area tags
  P2  they are bot_test_filters.TEST_AREAS, the names labels come from
  P3  Apply-Discord.py imports no bot module (the box run sends it alone)
  T1  a forum with every area tag open is left alone (no edit)
  T2  a missing area tag is added after the others, whose ids stay
  T3  a moderators-only area tag is opened with its id kept
  T4  a tag outside the plan stays, moderated or not
  T5  -Check says what would change and writes nothing
  T6  no room for the missing tags: nothing written, said as a failure
  T7  a refused edit is said as a failure
  T8  a required-tag forum then offers a tag a tester can pick
  T9  a text channel in the forum's place is left alone
"""
import os
import sys
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import asyncio
import importlib.util


PASS = []
FAIL = []


def yes(what, cond):
    (PASS if cond else FAIL).append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what)


try:
    import discord
except ImportError:
    print('SKIP  discord.py is not installed here, so the builder cannot be imported')
    print('')
    print('0 passed, 0 failed')
    sys.exit(0)

spec = importlib.util.spec_from_file_location(
    'build_discord_9530', os.path.join(HERE, 'Apply-Discord.py'))
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)

SAID = []
B.say = lambda mark, what: SAID.append((mark, what))
AREAS = ('Launcher', 'Installer', 'Discord', 'Website', 'In-Game')


def tag(name, tid, moderated=False):
    t = discord.ForumTag(name=name, moderated=moderated)
    t.id = tid
    return t


class Forum(discord.ForumChannel):
    """A forum stand-in: available_tags, a require flag and edit()."""

    available_tags = property(lambda self: self._tags)

    def __init__(self, tags, require=True, refuse=False):
        self.name = 'test-findings'
        self._tags = list(tags)
        self.require = require
        self.refuse = refuse
        self.edits = []

    async def edit(self, **kw):
        if self.refuse:
            raise discord.HTTPException(
                type('R', (), {'status': 400, 'reason': 'Bad Request'})(),
                {'message': 'Invalid Form Body', 'code': 50035})
        self.edits.append(kw)
        if 'available_tags' in kw:
            self._tags = list(kw['available_tags'])
        return self

    def can_post(self, tester_tags):
        """Discord's rule: a required-tag forum takes a post only with a tag
           the poster may apply, and a moderated tag needs Manage Threads."""
        open_tags = [t for t in self.available_tags if not t.moderated]
        picked = [t for t in open_tags if t.name in tester_tags]
        return bool(picked) or not self.require


def reset(check=False):
    del SAID[:]
    del B.failed[:]
    B.CHECK = check


def run(forum, check=False):
    reset(check)
    asyncio.run(B.keep_forum_tags(forum, SPEC, 'test-findings'))


def names(forum):
    return [t.name for t in forum.available_tags]


SPEC = next(s for _, specs in B.PLAN for s in specs if s['name'] == 'test-findings')
yes('P1 the plan gives #test-findings exactly the five area tags',
    tuple(SPEC.get('tags') or ()) == AREAS)
from bot_test_filters import TEST_AREAS
yes('P2 and they are the bot\'s area names, the ones a post\'s tag becomes a label from',
    tuple(SPEC.get('tags') or ()) == tuple(TEST_AREAS))
with open(os.path.join(HERE, 'Apply-Discord.py'), encoding='utf-8') as _f:
    _src = _f.read()
yes('P3 Apply-Discord.py imports no bot module, since the box run sends it without them',
    'import bot_' not in _src and 'from bot_' not in _src)

f = Forum([tag(n, 100 + i) for i, n in enumerate(AREAS)])
run(f)
yes('T1 a forum with every area tag open is left alone', not f.edits and not B.failed)

f = Forum([tag('Main', 1), tag('Launcher', 2), tag('In-Game', 3)])
run(f)
yes('T2 the missing area tags are added after the others',
    names(f) == ['Main', 'Launcher', 'In-Game', 'Installer', 'Discord', 'Website'])
yes('T2 the tags already there keep their ids',
    [t.id for t in f.available_tags[:3]] == [1, 2, 3])
yes('T2 the run says what it added',
    any(m == 'tags' and 'Installer, Discord, Website' in w for m, w in SAID))

f = Forum([tag('Main', 1, moderated=True)] +
          [tag(n, 10 + i, moderated=True) for i, n in enumerate(AREAS)])
before = f.can_post(['In-Game'])
run(f)
by = dict((t.name, t) for t in f.available_tags)
yes('T3 a moderators-only area tag is opened',
    all(not by[n].moderated for n in AREAS))
yes('T3 an opened tag keeps its id',
    [by[n].id for n in AREAS] == [10, 11, 12, 13, 14])
yes('T4 a tag outside the plan stays as it was, moderated',
    by['Main'].moderated and by['Main'].id == 1 and names(f)[0] == 'Main')
yes('T8 before the run a tester could not post with In-Game, after it they can',
    before is False and f.can_post(['In-Game']))
yes('T8 the forum still requires a tag', f.require is True)

f = Forum([tag('Launcher', 2, moderated=True)])
run(f, check=True)
yes('T5 -Check writes nothing', not f.edits and f.available_tags[0].moderated)
yes('T5 -Check says it would add and open tags',
    any(m == 'would change' and 'added' in w and 'Launcher open to everyone' in w
        for m, w in SAID))

f = Forum([tag('x%d' % i, i) for i in range(18)])
run(f)
yes('T6 no room for five more tags: nothing written',
    not f.edits and len(f.available_tags) == 18)
yes('T6 and the run says a person makes room',
    any('Discord takes 20' in line for line in B.failed))

f = Forum([tag('Launcher', 2, moderated=True)], refuse=True)
run(f)
yes('T7 a refused edit is said as a failure',
    any('kept its old tags' in line for line in B.failed))


class Text(object):
    name = 'test-findings'
    available_tags = ()

    async def edit(self, **kw):
        raise AssertionError('a text channel has no tags to edit')


run(Text())
yes('T9 a text channel in the forum\'s place is left alone', not B.failed and not SAID)

print('')
print('%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
