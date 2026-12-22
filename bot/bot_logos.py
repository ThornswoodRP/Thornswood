"""
/logo: a group's logo picture, and staff's Approve and Refuse.

Part of the bot: bot.py loads it (#9838).

Patrick, 21 Dec 2026: a group's logo picture is sent to the bot in Discord,
and staff press Approve or Refuse there. Somebody whose role may change their
group's look presses Send a picture in the game, which tells the site
(site/lib/logos.js), and then sends the picture here with /logo. The bot cuts
it square, makes it 128 pixels and shows it in #staff-updates with the two
buttons. The answer goes to the site, and the game takes the picture from it.

The message in #staff-updates is the only place the picture waits, so Approve
reads it back off that message. The buttons carry the site's number for the
picture, and work after a restart.
"""
import asyncio
import base64
import io
import json
import traceback
import urllib.request

import discord
from PIL import Image, ImageOps

from bot_core import KEY, SITE, WATCH_ID, client, log, tree
from bot_tickets import is_staff

LOGO_SIZE = 128
LOGO_BYTES = 8 * 1024 * 1024
LOGO_PIXELS = 40_000_000
NOT_THROUGH = 'That did not go through. Try again later.'


def ask_site(body):
    """The site's answer to one question about a logo, a dict."""
    req = urllib.request.Request(
        SITE + '/api/logo/bot', data=json.dumps(body).encode(),
        headers={'Content-Type': 'application/json', 'X-Thornswood-Key': KEY}, method='POST')
    with urllib.request.urlopen(req, timeout=12) as r:
        return json.load(r)


async def off_loop(work, *a):
    return await asyncio.get_running_loop().run_in_executor(None, work, *a)


def logo_of(raw):
    """The picture as the menu shows it: square, 128 pixels, WebP. None when
       it is no PNG, JPEG or WebP, or is bigger than anybody's logo."""
    try:
        with Image.open(io.BytesIO(raw), formats=('PNG', 'JPEG', 'WEBP')) as im:
            if im.width * im.height > LOGO_PIXELS:
                return None
            small = ImageOps.fit(ImageOps.exif_transpose(im).convert('RGBA'), (LOGO_SIZE, LOGO_SIZE))
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        return None
    out = io.BytesIO()
    small.save(out, 'WEBP', quality=85)
    return out.getvalue()


class LogoButton(discord.ui.DynamicItem[discord.ui.Button],
                 template=r'thornswood:logo:(?P<what>yes|no):(?P<id>[0-9a-f]{16})'):
    def __init__(self, what, logo_id):
        self.what, self.logo_id = what, logo_id
        super().__init__(discord.ui.Button(
            label='Approve' if what == 'yes' else 'Refuse',
            style=discord.ButtonStyle.success if what == 'yes' else discord.ButtonStyle.danger,
            custom_id='thornswood:logo:%s:%s' % (what, logo_id)))

    @classmethod
    async def from_custom_id(cls, interaction, item, match):
        return cls(match['what'], match['id'])

    async def callback(self, interaction):
        await decide_logo(interaction, self.what, self.logo_id)


async def decide_logo(interaction, what, logo_id):
    if not is_staff(interaction.user):
        await interaction.response.send_message('This button is for staff.', ephemeral=True)
        return
    await interaction.response.defer()
    message = interaction.message
    body = {'do': what, 'id': logo_id}
    try:
        if what == 'yes':
            picture = await message.attachments[0].read()
            body['picture'] = 'data:image/webp;base64,' + base64.b64encode(picture).decode()
        got = await off_loop(ask_site, body)
    except Exception:
        log('a logo could not be decided:\n' + traceback.format_exc())
        await interaction.followup.send(NOT_THROUGH, ephemeral=True)
        return
    if got.get('ok'):
        said = '%s by %s.' % ('Approved' if what == 'yes' else 'Refused', interaction.user.mention)
    else:
        said = str(got.get('said') or NOT_THROUGH)
    await message.edit(content='%s\n%s' % (message.content, said), view=None,
                       allowed_mentions=discord.AllowedMentions.none())


@tree.command(name='logo', description='Send the logo picture of your business, faction or hold.')
@discord.app_commands.describe(picture='A PNG, JPEG or WebP. It is cut to a square.')
@discord.app_commands.guild_only()
async def logo_cmd(interaction: discord.Interaction, picture: discord.Attachment):
    await interaction.response.defer(ephemeral=True)
    try:
        said = await send_logo(interaction.user, picture)
    except Exception:
        log('a logo could not be sent to staff:\n' + traceback.format_exc())
        said = NOT_THROUGH
    await interaction.followup.send(said, ephemeral=True)


async def send_logo(who, picture):
    """Put the picture in front of staff. Answers what to say to who sent it."""
    waiting = await off_loop(ask_site, {'do': 'mine', 'account': str(who.id)})
    if not waiting.get('ok'):
        return 'In the game, open Office, your group, Overview, and press Send a picture first.'
    small = await off_loop(logo_of, await picture.read()) if picture.size <= LOGO_BYTES else None
    if small is None:
        return 'That is not a PNG, JPEG or WebP picture under 8 MB.'
    view = discord.ui.View(timeout=None)
    view.add_item(LogoButton('yes', waiting['id']))
    view.add_item(LogoButton('no', waiting['id']))
    name = discord.utils.escape_markdown(str(waiting.get('name')))
    post = await client.get_channel(WATCH_ID).send(
        '**Logo of %s**%s, from %s' % (name, ' on Dev' if waiting.get('server') == 'dev' else '', who.mention),
        file=discord.File(io.BytesIO(small), 'logo.webp'), view=view,
        allowed_mentions=discord.AllowedMentions.none())
    try:
        got = await off_loop(ask_site, {'do': 'sent', 'id': waiting['id']})
    except Exception:
        await post.delete()
        raise
    if not got.get('ok'):
        await post.delete()
        return str(got.get('said') or NOT_THROUGH)
    return 'Staff have it. The game shows it once they approve it.'
