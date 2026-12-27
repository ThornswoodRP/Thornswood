"""
test-group-logos.py

A group's logo picture in Discord (bot_logos.py, #9838). Patrick, 21 Dec 2026:
the picture is sent to the bot, and staff press Approve or Refuse there.

Holds:

  G1 the picture is cut square to 128 pixels and kept small, and turned the
     way its camera says; anything that is no PNG, JPEG or WebP, or is huge,
     is refused
  G2 /logo with nothing waiting for that account posts nothing
  G3 /logo posts one message in #staff-updates, with Approve and Refuse and
     nobody mentioned, and then tells the site staff have it
  G4 when the site does not take that, the message goes again
  G5 Approve sends the site the picture on the message, Refuse sends none;
     the message says who, and its buttons go
  G6 the buttons are staff's
  G7 with the site down the message keeps its buttons
  G8 the buttons work after a restart: the bot listens for them by pattern

The bot is imported for real and the site is answered here. Read only. Never
connects to anything.
"""
import os
import sys
# bot\, the folder above: the bot's tests sit in bot\tests (#5341), and
# _pyguard and the bot are found from there.
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import asyncio
import base64
import inspect
import io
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

from PIL import Image  # noqa: E402

import harness_bot  # noqa: E402

bot = harness_bot.whole()
bot.log = lambda *a: None
bot.WATCH_ID = 7
ID = 'ab12' * 4
ASKED = []
ANSWERS = {}


def site(body):
    ASKED.append(body)
    got = ANSWERS[body['do']]
    if isinstance(got, Exception):
        raise got
    return got


bot.ask_site = site


def picture(size=(400, 200), kind='PNG', mode='RGB', exif=None, colour=(200, 30, 30)):
    im = Image.new(mode, size, colour)
    im.paste((30, 30, 200), (0, 0, size[0], size[1] // 2))
    out = io.BytesIO()
    im.save(out, kind, **({'exif': exif} if exif else {}))
    return out.getvalue()


class Post(object):
    def __init__(self, content, file=None, view=None, allowed_mentions=None):
        self.content, self.view, self.mentions = content, view, allowed_mentions
        raw = file.fp.read() if file else b''
        self.attachments = [Attachment(raw)]
        self.gone = False

    async def edit(self, content, view, allowed_mentions):
        self.content, self.view, self.mentions = content, view, allowed_mentions

    async def delete(self):
        self.gone = True


class Attachment(object):
    def __init__(self, raw, size=None):
        self.raw, self.size = raw, len(raw) if size is None else size

    async def read(self):
        return self.raw


class Channel(object):
    def __init__(self):
        self.posts = []

    async def send(self, content, **kw):
        self.posts.append(Post(content, **kw))
        return self.posts[-1]


class Press(object):
    """Somebody's press or command, and what they alone are told."""
    def __init__(self, roles, message=None):
        self.user = types.SimpleNamespace(id=55, mention='<@55>', roles=[
            types.SimpleNamespace(id=i, name=n) for i, n in enumerate(roles)])
        self.message = message
        self.said = []
        self.response = types.SimpleNamespace(send_message=self._say, defer=self._defer)
        self.followup = types.SimpleNamespace(send=self._say)

    async def _say(self, text, ephemeral=False):
        self.said.append((text, ephemeral))

    async def _defer(self, ephemeral=False):
        pass


STAFF = Channel()
bot.client = types.SimpleNamespace(get_channel=lambda i: STAFF if i == 7 else None)
WAITING = {'ok': True, 'id': ID, 'name': 'The *Bee*', 'server': 'main'}


async def slash(raw, size=None):
    p = Press([])
    await bot.logo_cmd.callback(p, Attachment(raw, size))
    return p.said


async def main():
    out = bot.logo_of(picture())
    im = Image.open(io.BytesIO(out))
    yes('G1 a wide picture comes out 128 by 128, a WebP of %d bytes' % len(out), im.size == (128, 128) and im.format == 'WEBP' and len(out) * 4 / 3 < 40000)
    noise = Image.effect_noise((900, 900), 90).convert('RGB')
    raw = io.BytesIO()
    noise.save(raw, 'PNG')
    yes('G1 the hardest picture there is still fits what the site takes', len(base64.b64encode(bot.logo_of(raw.getvalue()))) < 40000)
    turned = Image.Exif()
    turned[0x0112] = 3
    top = Image.open(io.BytesIO(bot.logo_of(picture((300, 300), 'JPEG', exif=turned)))).convert('RGB').getpixel((64, 10))
    yes('G1 a photo its camera marked upside down is turned (%s)' % (top,), top[0] > top[2])
    clear = Image.open(io.BytesIO(bot.logo_of(picture((64, 64), 'PNG', 'RGBA', colour=(0, 0, 0, 0)))))
    yes('G1 a see-through part stays see-through', clear.convert('RGBA').getpixel((64, 120))[3] == 0)
    huge = io.BytesIO()
    Image.new('1', (9000, 9000)).save(huge, 'PNG')
    yes('G1 no GIF, no other file, no cut-off one, none of 81 million pixels',
        [bot.logo_of(r) for r in (picture(kind='GIF'), b'hello', picture()[:60], huge.getvalue())] == [None] * 4)

    ANSWERS.update(mine={'ok': False})
    said = await slash(picture())
    yes('G2 with nothing waiting they are told where to press, and nothing is posted (%s)' % said[0][0],
        'press Send a picture first' in said[0][0] and said[0][1] is True and STAFF.posts == [])
    yes('G2 the site was asked for that account and nobody else', ASKED == [{'do': 'mine', 'account': '55'}])

    ANSWERS.update(mine=WAITING, sent={'ok': True})
    said = await slash(b'not a picture')
    yes('G1 and /logo says so (%s)' % said[0][0], 'not a PNG, JPEG or WebP' in said[0][0] and STAFF.posts == [])
    said = await slash(picture(), 9 * 1024 * 1024)
    yes('G1 as it does of a file over 8 MB, which it does not fetch', 'under 8 MB' in said[0][0] and STAFF.posts == [])

    del ASKED[:]
    said = await slash(picture())
    post = STAFF.posts[0]
    ids = [c.custom_id for c in post.view.children]
    yes('G3 staff get it with both buttons (%s)' % post.content, len(STAFF.posts) == 1 and
        ids == ['thornswood:logo:yes:' + ID, 'thornswood:logo:no:' + ID] and 'The \\*Bee\\*' in post.content and '<@55>' in post.content)
    yes('G3 nobody is mentioned by it', post.mentions.users is False and post.mentions.roles is False and post.mentions.everyone is False)
    yes('G3 and the site hears staff have it', ASKED[-1] == {'do': 'sent', 'id': ID} and said == [('Staff have it. The game shows it once they approve it.', True)])

    ANSWERS.update(sent={'ok': False, 'said': 'Nobody is waiting for that picture any more.'})
    said = await slash(picture())
    yes('G4 a press that was taken back meanwhile leaves no message', STAFF.posts[1].gone and said[0][0].startswith('Nobody is waiting'))
    ANSWERS.update(sent=OSError('down'))
    said = await slash(picture())
    yes('G4 nor does a site that went away', STAFF.posts[2].gone and said[0][0].startswith('That did not go through'))

    async def press(what, roles):
        button = await bot.LogoButton.from_custom_id(None, None, bot.LogoButton.__discord_ui_compiled_template__.fullmatch('thornswood:logo:%s:%s' % (what, ID)))
        p = Press(roles, post)
        await button.callback(p)
        return p.said

    del ASKED[:]
    was = post.content
    for roles in ([], ['Member'], ['Trial Gamemaster'], ['Jarl of Whiterun']):
        said = await press('yes', roles)
        yes('G6 %s decides nothing' % (roles or 'nobody'), ASKED == [] and said == [('This button is for staff.', True)] and post.content == was)
    ANSWERS.update(yes=OSError('down'))
    said = await press('yes', ['Moderator'])
    yes('G7 with the site down the buttons stay and they are told', post.view is not None and post.content == was and said[0][1] is True)
    ANSWERS.update(yes={'ok': True}, no={'ok': True})
    del ASKED[:]
    await press('yes', ['Moderator'])
    yes('G5 Approve sends the site the picture staff saw', ASKED == [{'do': 'yes', 'id': ID,
        'picture': 'data:image/webp;base64,' + base64.b64encode(post.attachments[0].raw).decode()}])
    yes('G5 the message says who, and its buttons go', post.view is None and post.content == was + '\nApproved by <@55>.')
    del ASKED[:]
    post.content = was
    await press('no', ['Owner'])
    yes('G5 Refuse sends no picture', ASKED == [{'do': 'no', 'id': ID}] and post.content.endswith('Refused by <@55>.'))
    ANSWERS.update(no={'ok': False, 'said': 'Nobody is waiting for that picture any more.'})
    post.content = was
    await press('no', ['Owner'])
    yes('G5 and one nobody waits for any more says that', post.content.endswith('\nNobody is waiting for that picture any more.'))

    yes('G8 the bot listens for the buttons from the start', 'add_dynamic_items(LogoButton)' in inspect.getsource(bot.Thornswood.setup_hook))


asyncio.run(main())
print('')
print('%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
