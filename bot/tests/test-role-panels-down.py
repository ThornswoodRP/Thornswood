"""
test-role-panels-down.py

The hold office panel and the faction panels come down (bot_panels_down.py).
Patrick, 21 Dec 2026: people are added to a faction and named to a hold's
offices in the game only, and the bot sets the role.

Holds:

  T1 at a start the bot deletes the office panel in #choose-your-hold, each
     faction's panel in its seats channel and the note left in #seats
  T2 and nothing else: not the hold panel, another person's post, or the
     bot's own post with none of those buttons
  T3 a second start deletes nothing, and a channel that is gone is passed by
  T4 a post Discord will not delete is written in bot.log, and the rest go on
  T5 nothing puts them back: no part of the bot makes those buttons

The bot is imported for real. Read only. Never connects to anything.
"""
import os
import sys
# bot\, the folder above: the bot's tests sit in bot\tests (#5341), and
# _pyguard and the bot are found from there.
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import asyncio
import glob
import types

os.environ.setdefault('DISCORD_TOKEN', 'not-a-real-token')

PASS = []
FAIL = []


def yes(what, cond):
    (PASS if cond else FAIL).append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what)


try:
    import discord  # noqa: F401,E402
except ImportError:
    print('SKIP  discord.py is not installed here, so the bot cannot be imported')
    print('')
    print('0 passed, 0 failed')
    sys.exit(0)

import harness_bot  # noqa: E402

bot = harness_bot.whole()
SAID = []
bot.log = lambda *a: SAID.append(' '.join(str(x) for x in a))
bot.client = types.SimpleNamespace(user=types.SimpleNamespace(id=1))


class Message(object):
    def __init__(self, content='', ids=(), author=1, stuck=False):
        self.content = content
        self.author = types.SimpleNamespace(id=author)
        self.components = [types.SimpleNamespace(children=[
            types.SimpleNamespace(custom_id=i) for i in ids])] if ids else []
        self.stuck = stuck
        self.channel = None

    async def delete(self):
        if self.stuck:
            raise RuntimeError('Missing Permissions')
        self.channel.posts.remove(self)


class Channel(object):
    def __init__(self, name, posts):
        self.name = name
        self.posts = posts
        for m in posts:
            m.channel = self

    def history(self, limit=None):
        async def walk():
            for m in list(self.posts)[:limit]:
                yield m
        return walk()


def server(channels):
    return types.SimpleNamespace(name='Fixture', text_channels=channels, voice_channels=[])


def left(ch):
    return [m.content for m in ch.posts]


async def main():
    office = ['thornswood:office:%s:%s' % (k, o) for o in ('court', 'steward', 'guard') for k in ('add', 'remove')]
    faction = ['thornswood:faction:add', 'thornswood:faction:remove',
               'thornswood:faction:add:officer', 'thornswood:faction:remove:officer']
    holds = Channel(bot.HOLD_CHANNEL[0], [
        Message('**Hold offices**', office), Message('pick a hold', ['thornswood:hold:whiterun']),
        Message('hello'), Message('a copy', office, author=2)])
    comp = Channel('companions-seats', [Message('The Companions: seats', faction), Message('the bot, saying something else')])
    trading = Channel('free-skyrim-trading-company-seats', [Message('seats', faction)])
    old = Channel('seats', [Message('**Faction panels have moved**\n\nEach faction has its own seats channel')])
    chat = Channel('companions', [Message('not a place it looks', faction)])
    g = server([holds, comp, trading, old, chat])
    await bot.take_down_role_panels(g)
    yes('T1 the office panel, every faction\'s panel and the note in #seats are deleted',
        '**Hold offices**' not in left(holds) and 'The Companions: seats' not in left(comp)
        and trading.posts == [] and old.posts == [])
    yes('T2 the hold panel, somebody else\'s post and the bot\'s other posts stay',
        left(holds) == ['pick a hold', 'hello', 'a copy'] and left(comp) == ['the bot, saying something else']
        and len(chat.posts) == 1)
    SAID[:] = []
    await bot.take_down_role_panels(g)
    await bot.take_down_role_panels(server([]))
    yes('T3 a second start deletes nothing, and channels that are gone are passed by', SAID == [] and len(holds.posts) == 3)

    stuck = Channel(bot.HOLD_CHANNEL[0], [Message('**Hold offices**', office, stuck=True)])
    comp = Channel('companions-seats', [Message('seats', faction)])
    await bot.take_down_role_panels(server([stuck, comp]))
    yes('T4 a post Discord will not delete is in bot.log with why, and the others still go',
        comp.posts == [] and any('could not take the role panel down in #' + stuck.name in s and 'Missing Permissions' in s
                                 for s in SAID))

asyncio.run(main())


def makes_buttons(path):
    with open(path, encoding='utf-8') as f:
        text = f.read()
    return any(w in text for w in ('thornswood:office:', 'thornswood:faction:'))


makes = [os.path.basename(p) for p in glob.glob(os.path.join(HERE, '*.py'))
         if os.path.basename(p) != 'bot_panels_down.py'
         and makes_buttons(p)]
yes('T5 no part of the bot makes those buttons again' + (': ' + ', '.join(makes) if makes else ''), not makes)

print('')
print('%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
