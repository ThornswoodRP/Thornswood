"""
test-10483-pictures.py

The pictures Apply-Discord.ps1 -OnBox -Pictures puts up in Discord (#10483):

  P1 every file it names is in bot\\, is the size Discord asks for and under
     Discord's 10 MB
  P2 it puts up the server's icon, banner and invite background and the bot's
     own picture, and says the address of each one that was up first
  P3 a banner the server's boosts do not give it is said and not sent
  P4 with -Check nothing is sent
  P5 a picture Discord refuses is a failure, and the others still go up

Apply-Discord.py is imported for real, under another name, so its __main__
block never runs. Never connects to anything.
"""
import os
import sys
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import asyncio
import contextlib
import importlib.util
import io
import types

from PIL import Image

PASS = []
FAIL = []


def yes(what, cond):
    (PASS if cond else FAIL).append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what)


try:
    import discord  # noqa: F401
except ImportError:
    print('SKIP  all of it: discord.py is not on this machine')
    sys.exit(0)

os.environ['DISCORD_TOKEN'] = 'not-a-token'
spec = importlib.util.spec_from_file_location('apply_discord', os.path.join(HERE, 'Apply-Discord.py'))
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)

SIZES = {'server-icon-512.png': (512, 512), 'server-banner-960x540.png': (960, 540),
         'invite-splash-1920x1080.jpg': (1920, 1080), 'thornswood-bot-1024.png': (1024, 1024)}
named = [p[1] for p in build.GUILD_PICTURES] + [build.BOT_PICTURE]
yes('P1 it names the four pictures', sorted(named) == sorted(SIZES))
for name in named:
    path = os.path.join(HERE, name)
    with Image.open(path) as im:
        size = im.size
    yes('P1 %s is %d by %d and under 10 MB' % ((name,) + SIZES[name]),
        size == SIZES[name] and os.path.getsize(path) < 10 * 1024 * 1024)


class Taker(object):
    """The guild or the bot's own user: keeps what it is told to change."""
    def __init__(self, features=(), refuse=None):
        self.features = list(features)
        self.refuse = refuse
        self.sent = {}
        pic = types.SimpleNamespace(url='https://cdn.example/old.png')
        self.icon = self.banner = pic
        self.splash = None
        self.display_avatar = pic

    async def edit(self, reason=None, **what):
        for k, v in what.items():
            if k == self.refuse:
                raise ValueError('Unsupported image type given')
            self.sent[k] = v


def run(guild, me, check=False):
    build.CHECK = check
    del build.failed[:]
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        asyncio.run(build.put_pictures(guild, me))
    return out.getvalue()


BOTH = ('BANNER', 'INVITE_SPLASH')
g, me = Taker(BOTH), Taker()
said = run(g, me)
yes('P2 the icon, the banner and the invite background go up',
    all(g.sent.get(f) == build.picture_bytes(n) for _w, n, f, _x in build.GUILD_PICTURES))
yes("P2 and the bot's own picture", me.sent.get('avatar') == build.picture_bytes(build.BOT_PICTURE))
yes('P2 it says what was up, and that there was no invite background',
    said.count('https://cdn.example/old.png') == 3 and 'invite background: none' in said and not build.failed)

g, me = Taker(('INVITE_SPLASH',)), Taker()
said = run(g, me)
yes('P3 no banner is sent to a server that has none, and it says so',
    sorted(g.sent) == ['icon', 'splash'] and 'no server banner' in said and not build.failed)

g, me = Taker(BOTH), Taker()
run(g, me, check=True)
yes('P4 -Check sends nothing', not g.sent and not me.sent)

g, me = Taker(BOTH, refuse='icon'), Taker()
run(g, me)
yes('P5 a refused icon is a failure and the rest still go up',
    len(build.failed) == 1 and sorted(g.sent) == ['banner', 'splash'] and 'avatar' in me.sent)

print('\n%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
