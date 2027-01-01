#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
  Apply-Discord.py

  Builds the whole Thornswood Discord in one run: roles, categories, channels,
  permissions, and the words in the read only channels.

  Safe to run more than once. Anything already there by name is left alone,
  anything missing is made, and the read only posts are rewritten from
  content.py. So changing the rules is an edit and a re run, not forty clicks.

      pip install -U discord.py
      python Apply-Discord.py

  It never deletes anything unless DISCORD_PRUNE=1 is set, and even then only
  inside the categories it made and only names it knows it no longer wants.
  The names in KEEP are never deleted, whatever any other list in here says.
  One more thing goes without it: a role left under a name the plan renamed
  (ROLE_WAS), beside the one with the new name, and only while nobody holds it.

  It wants a bot token. Put it in the environment rather than on the command
  line, so it does not sit in your shell history:

      $env:DISCORD_TOKEN = 'paste-it-here'
      python Apply-Discord.py

  Or run Apply-Discord.ps1, which asks for it without showing it.

  Before any of that:

    1. https://discord.com/developers/applications, the same application the
       website login uses is fine, or a new one.
    2. Bot in the sidebar. Add a bot, then Reset Token and copy it.
    3. Under Bot, turn ON "Server Members Intent". Leave the other two OFF.
    4. OAuth2 then URL Generator: tick "bot", then "Administrator", open the
       URL it makes and add it to the Thornswood server. The bot keeps
       Administrator, for a build and the rest of the time (#3317, Patrick,
       22 Oct 2026: "the bot will keep admin"). A build makes the Owner and
       Co-Owner roles, which carry Administrator, and Discord refuses that
       from a bot without it.
    5. Server Settings, Enable Community. Without it there are no forum
       channels, no announcement channels and no rules screen, and this falls
       back to plain text channels for those. That screen asks for a
       Community Updates and a Safety Notifications channel: take what it
       offers, and the next run of this moves both to #staff-updates.

  The bot needs to be ABOVE the roles it creates, so drag its own role to the
  top of the role list once it has joined.

  ADMINISTRATOR STAYS ON. It used to come off after every build and go back
  on before the next; Patrick ended that on 22 Oct 2026 (#3317). RUN_BITS
  below is still what bot.py itself uses, and the audit says when the bot is
  without Administrator or one of those. To see the invite link without
  building anything, and without a token:

      python Apply-Discord.py --invite <application id>

  The application id is on the developer portal's General Information page.
"""

import asyncio
import json
import os
import re
import sys
import types

# ----------------------------------------------------- the running set --
# What bot.py does once the build is over, and nothing more. Each one is
# Discord's own bit number from its permissions page,
# https://docs.discord.com/developers/topics/permissions, not a discord.py
# name, so the integer can be checked against the page by hand. It is read
# off what bot.py calls:
#
#   Manage Channels           log_channel makes the staff only #tickets when
#                             there is none
#   View Channel              every channel it reads or posts in
#   Send Messages             join cards, panels, alerts, closed tickets
#   Attach Files              the join card is a picture
#   Read Message History      finds its own panels to edit in place
#   Manage Roles              the hold and ping buttons give and take roles,
#                             and the two ping roles are made when missing
#   Manage Threads            a ticket thread is private and not invitable, so
#                             only a moderator can add people to it, Close
#                             locks it, and a ticket is deleted 365 days
#                             after it closes (#2353)
#   Create Public Threads     threads the bot opens (the Live smoke session
#                             thread until 11 Oct; forum posts need only Send)
#   Create Private Threads    one per ticket
#   Send Messages in Threads  writes the ticket into its thread
#   Manage Events             a notice labelled "notice: event" makes a
#                             Discord Event (bot_public_notices.py, #7523)
#   Pin Messages              a notice labelled "notice: pin" in #updates or
#                             #announcements (bot_public_notices.py, #7523)
#
# Left out on purpose: Administrator, Manage Server, Manage Webhooks, Manage
# Messages and Embed Links, which only the build uses or nothing uses. Interaction replies and direct messages need no permission.
# The bot holds Administrator as well, for good (#3317, Patrick, 22 Oct 2026),
# so these are the record of what the running bot uses, not its role.
RUN_BITS = (
    ('Manage Channels',           4),
    ('View Channel',             10),
    ('Send Messages',            11),
    ('Attach Files',             15),
    ('Read Message History',     16),
    ('Manage Roles',             28),
    ('Manage Events',            33),
    ('Manage Threads',           34),
    ('Create Public Threads',    35),
    ('Create Private Threads',   36),
    ('Send Messages in Threads', 38),
    ('Pin Messages',             51),
)
RUN_PERMISSIONS = sum(1 << bit for _, bit in RUN_BITS)


def invite_url(app_id, permissions=1 << 3):
    """The bot invite, as https://docs.discord.com/developers/topics/oauth2
       describes it: the application id, scope bot, and the permissions
       integer. Opened for a bot already in the server, it sets these on the
       bot's own role."""
    return ('https://discord.com/oauth2/authorize?client_id=%s&scope=bot'
            '&permissions=%d' % (app_id, permissions))


def say_invite(app_id):
    """All --invite prints: the link that adds the bot with Administrator,
       which it keeps (#3317, Patrick, 22 Oct 2026)."""
    print('  Open this to add the bot with Administrator, which it keeps:')
    print('    ' + invite_url(app_id))
    print('')
    print('  Of that, the running bot itself uses:')
    print('    ' + ', '.join(n for n, _ in RUN_BITS))


# THE DRY PATH. Before discord.py is imported and before any token is read,
# so it runs anywhere, connects to nothing and changes nothing.
if __name__ == '__main__' and '--invite' in sys.argv:
    _rest = sys.argv[sys.argv.index('--invite') + 1:]
    _app = (_rest[0] if _rest else os.environ.get('DISCORD_CLIENT_ID', '')).strip()
    if not _app.isdigit():
        sys.exit('Say which application: python Apply-Discord.py --invite '
                 '<application id>. It is on the developer portal\'s General '
                 'Information page.')
    say_invite(_app)
    sys.exit(0)

try:
    import discord
except ImportError:
    sys.exit("discord.py is not installed. Run:  pip install -U discord.py")

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import content as C
import trust

TOKEN = os.environ.get('DISCORD_TOKEN', '').strip()
# Deleting is off unless asked for, because a script that quietly removes
# channels is a script nobody should run twice.
PRUNE = os.environ.get('DISCORD_PRUNE', '') == '1'

# ROLES AND NOTHING ELSE.
#
# The whole script is safe to re-run and deletes nothing without
# DISCORD_PRUNE, but safe to re-run is not the same as changes only what I
# meant. It also creates any channel or category the plan names and the
# server has not got, rewrites the read-only posts out of content.py, and
# edits the guild's system and AFK channel settings.
#
# On 23 September the only thing wanted was the Banned role, which had
# never been created, and the permission given was for exactly that: add
# that role and reorder roles, add nothing else and remove nothing. So
# there is a switch that means it, rather than a promise that the rest
# would probably be a no-op.
#
#     python Apply-Discord.py --roles-only
ROLES_ONLY = ('--roles-only' in sys.argv) or os.environ.get('DISCORD_ROLES_ONLY', '') == '1'
# Rewriting the read only posts means deleting the bot's old messages and
# sending them again, in seven channels. Doing that on every run makes a one
# channel change look like the server being rebuilt, so it is opt in now.
POSTS = os.environ.get('DISCORD_POSTS', '') == '1'
CHECK = os.environ.get('DISCORD_CHECK', '') == '1'

# ONE PART OF THE PLAN AND NOTHING ELSE (#2519).
#
# A whole run does more than the part a change was approved for: it puts
# every role back in its place, lets the bot into every gated channel it is
# not in yet, sets topics and the server's join, AFK and notice settings, and
# lists or prunes what left the plan. On 22 Oct the Gamemasters category, the
# Attach Files overwrite on #welcome-travelers and the GM Rules pin were
# approved, and a whole -Check also planned role moves, #jukebox and two
# server or channel settings. ONLY names the categories and channels a run
# may touch, comma separated:
#
#     $env:DISCORD_ONLY = 'Gamemasters,welcome-travelers'
#     python Apply-Discord.py
#
# A category named here is made if missing, with every channel PLAN puts in
# it; a channel named here is made or kept in its own category, which is not
# made for it. No role is made or moved, nothing is listed for pruning or
# pruned, no webhook is made, and no server setting is changed. A name PLAN
# does not have stops the run before Discord is asked anything.
#
# With POSTS as well, the read only posts of the channels named, and of no
# other channel, are rewritten with their Changelog threads (#3656: the -Only
# lore,factions -Posts run of 27 Oct wrote nothing, because ONLY returned
# before the post step, and the one other way to rewrite two posts was a
# whole run, which rewrites all seven and moves roles). Without POSTS no post
# is written.
ONLY = [n.strip() for n in os.environ.get('DISCORD_ONLY', '').split(',') if n.strip()]

# THE AUDIT (#3317). Reads the live server and says where it differs from this
# plan, and changes nothing: no role, channel, post, webhook or setting is
# touched, and nothing is written beside the code.
#
# Patrick asked on 22 Oct for every role's permissions to be right globally,
# per category, per channel and for the bot, and for nobody to hold two ranks
# of one staff category. The plan below only says what a channel this MAKES
# gets, and the live server was gated by hand, so the only way to know what
# people can really do is to read it. This is that read, as a tool anybody can
# run again, rather than a one-off look:
#
#     python Apply-Discord.py --audit
#     .\Apply-Discord.ps1 -OnBox -Audit
#
# It says: the bot's own permissions against the running set, each role's
# permissions against ROLES, who holds each staff rank and every double rank
# (STAFF_RANKS), every planned category and channel whose overwrites differ
# from what its mode gives, and the channels the plan does not name.
AUDIT = ('--audit' in sys.argv) or os.environ.get('DISCORD_AUDIT', '') == '1'

# GIVING A STAFF RANK (#3317). Patrick named who holds the council's new
# ranks: Djinn is Co-Owner, he is Lead Dev and Mira-Mira is Lead Content Creator.
# The role list in Discord is the only place that is said, and nothing but a
# hand in Server Settings gave a role before this, so the build gives one by
# name, the same way every time:
#
#     $env:DISCORD_GIVE = 'Co-Owner=WiccanDjinn;Lead Dev=Patrick Thornwood'
#     .\Apply-Discord.ps1 -OnBox -Give 'Co-Owner=WiccanDjinn','Lead Dev=Patrick Thornwood'
#
# Only a staff rank (STAFF), only to one member matched exactly by id, user
# name, display name or server nickname, never a second rank of a category
# somebody already holds one of (doubles), and never to somebody holding a
# seat (seat_clashes). Nothing else in the run happens, and with -Check it
# only says what it would give.
GIVE = [tuple(p.strip() for p in e.split('=', 1)) if '=' in e else (e.strip(), '')
        for e in os.environ.get('DISCORD_GIVE', '').split(';') if e.strip()]
GUILD  = os.environ.get('DISCORD_GUILD', '').strip()   # optional server id

# THE SERVER'S AND THE BOT'S PICTURES (#10483). Until 27 Dec 2026 each was put
# up by hand, so a new logo reached Discord only when somebody remembered.
# scripts/dev/Build-Logo.py makes all four from the artist's drawings, and
#
#     .\Apply-Discord.ps1 -OnBox -Pictures
#
# puts them up and does nothing else. It says the address of each picture that
# is up before it changes it, so the old one can be kept, and with -Check it
# says that and stops. A banner and an invite background need the server's
# boosts, so one Discord does not offer is said and left alone.
PICTURES = os.environ.get('DISCORD_PICTURES', '') == '1'
# (what, file, the guild's own name for it, the feature it needs)
GUILD_PICTURES = [('server icon', 'server-icon-512.png', 'icon', None),
                  ('server banner', 'server-banner-960x540.png', 'banner', 'BANNER'),
                  ('invite background', 'invite-splash-1920x1080.jpg', 'splash', 'INVITE_SPLASH')]
BOT_PICTURE = 'thornswood-bot-1024.png'

WEBHOOK_OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                           'news-webhook.txt')

# ------------------------------------------------------------------ roles --
# Top of this list is the top of the role list. Colour, whether it shows in its
# own group down the side, and what it can do.
#
# Names are Thornswood's rather than Skyrim's job titles, because "Moderator"
# beside "Jarl of Whiterun" reads like two different servers.
#
# THE STAFF COUNCIL (#3317, Patrick, 22 Oct 2026). Each staff category has a
# lead, the leads are the council and decide together, and Owner and Co-Owner
# make the final call. Administrator is for Owner and Co-Owner only; every lead
# gets COUNCIL, which is moderation and nothing that could break the server by
# a misclick. Dev held Administrator until then and holds none now. Every
# other role carries nothing of its own: @everyone holds the everyday set, and
# what a role opens is exactly the channels that name it, so the audit reads
# plainly.
ADMIN = discord.Permissions(administrator=True)
MOD   = discord.Permissions(
    manage_messages=True, kick_members=True, ban_members=True,
    moderate_members=True, manage_threads=True, mute_members=True,
    move_members=True, deafen_members=True, read_message_history=True,
    view_channel=True, send_messages=True, embed_links=True,
    attach_files=True, connect=True, speak=True)
GM    = discord.Permissions(
    manage_messages=True, moderate_members=True, manage_threads=True,
    read_message_history=True, view_channel=True, send_messages=True,
    embed_links=True, attach_files=True, connect=True, speak=True,
    mute_members=True, move_members=True)
# A lead: everything a Moderator and a Gamemaster can do, plus mentioning a
# whole role in an announcement, the server's events, reading who did what,
# and giving roles. Not Manage Channels or Manage Server.
#
# MANAGE ROLES FOR THE LEADS AND SUPPORT (#3317, Patrick, 22 Oct, page card
# q-3317-who-gives-roles, B): they give the role of an accepted application
# by hand. Discord lets a holder give any role below their own highest and
# edit those roles, so the written rule is that each gives only their own
# category's roles (Support: Playtester), and the audit names every role
# given. Every staff role sits above every other role for this reason.
COUNCIL = discord.Permissions(
    MOD.value | GM.value |
    discord.Permissions(mention_everyone=True, manage_events=True,
                        create_events=True, view_audit_log=True,
                        manage_nicknames=True, manage_roles=True).value)
# The Moderator role itself also manages channels (Patrick gave it by hand
# on 28 Nov 2026, 12:19 PM MT, and kept it on page card
# q-layout-mod-channels, A). Only the role: MOD stays the set the council
# is built from, so the leads do not get Manage Channels with it.
MODERATOR = discord.Permissions(MOD.value | discord.Permissions(manage_channels=True).value)
# Support handles tickets: it closes and archives the private ticket threads
# it is added to, and gives Playtester to an accepted playtest application.
SUPPORT = discord.Permissions(manage_threads=True, manage_roles=True)
NONE  = discord.Permissions.none()
# The everyday set @everyone holds server wide. The build gives @everyone any
# of these it is missing and takes nothing else away (keep_everyone). Every
# read and public channel leans on it: their overwrites only take posting
# away, so View Channels has to come from here. The live server went without
# View Channels (the audit of 10 Nov 2026), and somebody who joined saw
# neither Start Here nor Applications, while a Member saw only Information,
# the one gate that named Member then.
PLAIN = discord.Permissions(
    view_channel=True, send_messages=True, read_message_history=True,
    embed_links=True, attach_files=True, add_reactions=True,
    use_external_emojis=True, connect=True, speak=True, stream=True,
    create_public_threads=True, send_messages_in_threads=True,
    use_application_commands=True)

# Raven Rock is a hold like the nine (#3317, Patrick, 22 Oct, page card
# q-3317-raven-rock, A): its Citizen role, its pick on the hold panel and its
# own category.
HOLDS = ['Whiterun', 'Solitude', 'Windhelm', 'Riften', 'Markarth',
         'Dawnstar', 'Morthal', 'Falkreath', 'Winterhold', 'Raven Rock']


def hold_slug(hold):
    """A hold's channel name: "raven-rock"."""
    return hold.lower().replace(' ', '-')

# THE STAFF, one place (#3317). Each category's ranks, highest first. One
# person holds at most one rank of a category (Patrick: "people dont have
# double roles like dev and lead dev, they can have Owner and Lead Dev as those
# are separate"); ranks of two categories are fine. Owner and Co-Owner are a
# category of their own for that rule. The audit reports a double, and the
# rule is written in every staff space's rules.
#
# space is the category of channels that rank works in; prefix names them.
OWNERS = ('Owner', 'Co-Owner')
STAFF_CATEGORIES = (
    # name          space          prefix     lead                   ranks under the lead
    ('Dev',         'Dev',         'dev',     'Lead Dev',            ('Dev',)),
    ('Gamemasters', 'Gamemasters', 'gm',      'Lead Gamemaster',     ('Gamemaster', 'Trial Gamemaster')),
    ('Loremasters', 'Loremasters', 'lore',    'Lead Loremaster',     ('Loremaster',)),
    ('Moderation',  'Moderation',  'mod',     'Lead Moderator',      ('Moderator',)),
    ('Content',     'Content',     'content', 'Lead Content Creator', ('Content Creator',)),
    ('Support',     'Support',     'support', 'Lead Support',        ('Support',)),
)
LEADS = tuple(c[3] for c in STAFF_CATEGORIES)
# The council: who decides, reads every staff space and posts every
# announcement.
COUNCIL_ROLES = OWNERS + LEADS
STAFF_RANKS = (('Owner', OWNERS),) + tuple(
    (c[0], (c[3],) + c[4]) for c in STAFF_CATEGORIES)
# Everybody on staff, whatever their category.
STAFF = OWNERS + tuple(n for c in STAFF_CATEGORIES for n in (c[3],) + c[4])
# Who is pulled into every ticket: the council and the ranks that answer
# tickets. bot.py's STAFF_ROLES default and Install-Bot's -StaffRoles default
# are this list, by name (test-3317-give.py holds the three together).
TICKET_STAFF = COUNCIL_ROLES + ('Gamemaster', 'Dev', 'Loremaster', 'Moderator')


def space_of(name):
    """The staff category whose space is called name, or None."""
    for c in STAFF_CATEGORIES:
        if c[1] == name:
            return c
    return None


# THE ORDER (#3317, Patrick, 22 Oct, page card q-3317-member-list): every
# staff role above every other role ("Staff roles are higher than any roles
# from Patreon, in game positions, holds, server booster etc."), then the
# seats of the world, Jarls and then faction leaders, then Server Booster and
# Patreon, then the Patreon tiers, then Playtester. Each of those shows in its own group in the
# member list; everything under Playtester keeps its colour and shows under
# the highest group a person holds. This list is what puts the roles in
# order on every run: a role in the wrong place here drags the real one
# with it.
ROLES = [
    # name                   colour    hoist  permissions
    ('Owner',                0xC9A24B, True,  ADMIN),
    ('Co-Owner',             0xC9A24B, True,  ADMIN),
    ('Lead Dev',             0x9B7BD4, True,  COUNCIL),
    ('Lead Gamemaster',      0x3E8FBF, True,  COUNCIL),
    ('Lead Loremaster',      0x57B8A0, True,  COUNCIL),
    ('Lead Moderator',       0x6FA05A, True,  COUNCIL),
    ('Lead Content Creator', 0xD2603F, True,  COUNCIL),
    ('Lead Support',         0xB8A04E, True,  COUNCIL),
    ('Dev',                  0x9B7BD4, True,  NONE),
    ('Gamemaster',           0x4F9BC7, True,  GM),
    ('Loremaster',           0x57B8A0, True,  NONE),    # writes the world
    ('Trial Gamemaster',     0x79BCDB, True,  GM),
    ('Moderator',            0x6FA05A, True,  MODERATOR),
    ('Content Creator',      0xD2603F, True,  NONE),    # Thornswood's own content
    ('Support',              0xC9B46A, True,  SUPPORT),
]

# THE BOTS (Patrick, 12 Nov 2026: "add a role called Clanker and make it be
# one that stands out and include Paetreon, Thornswood, Jukebox, and
# Dishboard"). Every bot in the server holds it, these four and any added
# later (give_bots_clanker), so they show in one group of their own in the
# member list, under staff and above everybody else. A bright colour no other
# role uses, and no permissions: each bot's own role is what lets it work.
CLANKER = 'Clanker'
ROLES.append((CLANKER, 0x00E5FF, True, NONE))

# In world. One Jarl per hold, and a hold for everybody else to belong to.
# The Jarls are shown in their own group, the seats of the world; a Citizen
# role keeps its colour and shows under Playtester (#3317, page card
# q-3317-member-list).
#
# Every hold has its Jarl, Court, Steward and Guards (#2551), Raven Rock
# included since 16 Oct, because the game has its board, its drop box and its
# jail; since #3317 it is one of HOLDS as well.
OFFICE_HOLDS = list(HOLDS)

# What a hold's seat is called where it is not Jarl. Raven Rock is Dunmer and
# is led by a councilor (The Infamous Storyteller, 23 Dec 2026). The same in
# bot_holds.py, site/lib/members.js and the gamemode's property.ts.
SEAT_TITLES = {'Raven Rock': 'Councilor'}


def seat_title(hold):
    return SEAT_TITLES.get(hold, 'Jarl')


def jarl_role(hold):
    return seat_title(hold) + ' of ' + hold


# THE HIGH KING (Patrick, 29 Nov 2026, page card q-kingdom-high-king, B): a
# seat people apply for in #apply-for-a-seat, like a Jarl's, and the head of
# the Kingdom of Skyrim category. Shown first in the seats of the world,
# above the Jarls, and nobody on staff may hold it (SEATS).
HIGH_KING = 'High King'
ROLES.append((HIGH_KING, 0xF0D27A, True, NONE))

for _h in OFFICE_HOLDS:
    ROLES.append((jarl_role(_h), 0xE0C56A, True, NONE))
JARLS = tuple(jarl_role(_h) for _h in OFFICE_HOLDS)

# THE FACTION LEADERS (#3317, Patrick, 22 Oct, page card q-3317-faction-roles,
# A): one "<faction> Leader" role per named faction, shown in its own group
# under the Jarls, given from an accepted Faction Leader application. The
# factions are bot/factions.json, the list the application already offers;
# a faction's role uses its short name, the way Patrick wrote them
# ("Thalmor Leader, Free Skyrim Trading Company Leader"). A Jarl is a faction
# leader too, with its own application. Nobody on staff holds either seat
# (#3317, Patrick, 22 Oct, 11:03 AM), and the audit says so when one does.
FACTION_SHORT = {'Thalmor Remnant': 'Thalmor', 'The Companions': 'Companions'}


def _factions():
    import json as _json
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)),
                           'factions.json'), encoding='utf-8') as f:
        return [str(n) for n in _json.load(f)]


FACTIONS = _factions()
FACTION_LEADERS = tuple(FACTION_SHORT.get(f, f) + ' Leader' for f in FACTIONS)
# Each faction's member role is its short name. It follows the faction's book
# in the game: the Leader adds and removes people there, and the site sets the
# role with the bot's token (Patrick, 21 Dec 2026).
FACTION_MEMBERS = tuple(FACTION_SHORT.get(f, f) for f in FACTIONS)


def faction_slug(faction):
    """A faction's channel name: its short name, lower case, hyphens."""
    return FACTION_SHORT.get(faction, faction).lower().replace(' ', '-')


for _name in FACTION_LEADERS:
    ROLES.append((_name, 0xD9B45A, True, NONE))
# The seats of the world: who nobody on staff may also be.
SEATS = (HIGH_KING,) + JARLS + FACTION_LEADERS

# Made by Discord and by Patreon, so only placed and grouped here (NOT_MADE
# below): the build sets their member-list group and nothing else of theirs.
# Patreon's own role is the one group for every supporter, the tiers keep
# their colours (page card q-3317-patreon-group, recommended A, waiting).
ROLES.append(('Server Booster', 0xD98FB0, True,  NONE))   # boosted the server
ROLES.append(('Patreon',        0xF96854, True,  NONE))

# The four Patreon tiers, the top tier first. Patreon hands these out
# itself once the Discord is connected in its settings, so nothing here
# ever assigns them. Sweetroll Thief is the $15 tier, named by Patrick on
# 29 Nov (#7593). Each shows in its own group in the member list, above
# Playtester (Patrick, 30 Nov: "the patron tiers should show and they
# should be above playtester"), and under Patreon's own role, which is
# the Patreon bot's: a bot can only hand out the roles below its own.
ROLES.append(('Sweetroll Thief',     0xE3A857, True,  NONE))
ROLES.append(('Thalmor Boot-Licker', 0x9FBE6B, True,  NONE))
ROLES.append(('Talos Worshiper',     0xD8B24C, True,  NONE))
ROLES.append(('Milk Drinker',        0xBFD3DE, True,  NONE))

ROLES.append(('Playtester',     0xC07A4E, True,  NONE))

for _h in HOLDS:
    ROLES.append(('Citizen of ' + _h, 0x8FA9B8, False, NONE))

# THE OFFICES A JARL GIVES (#2551). Patrick, 15 Oct: each hold has a Court, a
# Steward and its Guards, and they are Discord roles, so the role is the one
# truth for who holds one, in the game and here. That hold's Jarl, or staff,
# gives and takes them in the game (Patrick, 21 Dec 2026), and the site sets
# the role with the bot's token. "Steward of <Hold>" replaces the one
# shared steward office the game kept by itself. The role is on the account,
# and the game keeps which one character of the account holds the office
# (Patrick, 16 Oct: character based, not account based).
#
# The running bot also makes any of these, and the Jarl roles, that are
# missing when it starts (bot.py, ensure_office_roles), so they exist without
# a build; a build then puts them in this order.
#
# NOT HOISTED (Patrick, 15 Oct: "they must not be shown separately in the
# member list"). They sit under the Citizen roles, so a citizen who also holds
# one keeps their Citizen colour.
#
# The site reads them by these exact names (site\server.js, OFFICE_ROLE), and
# so does the bot (bot_offices.py, office_role). A name changed here and not
# there leaves the office with nobody in it.
OFFICE_ROLES = []
for _h in OFFICE_HOLDS:
    OFFICE_ROLES.append(_h + ' Court')
    OFFICE_ROLES.append('Steward of ' + _h)
    OFFICE_ROLES.append('Guard of ' + _h)
for _name in OFFICE_ROLES:
    ROLES.append((_name, 0xA8977A, False, NONE))

# THE FACTIONS' MEMBERS (#3317, Patrick, 22 Oct: 16 factions, page card
# q-3317-faction-roster B, each with its entry in lore/factions.md,
# approved by him the same day). One role per faction, its short name, held by
# whoever is in the faction's book in the game. Not shown on their own.
#
# The Free Skyrim Trading Company's (#1393, docs/systems/trading-company.md)
# was the role called Trading Company, renamed to the faction's name
# (ROLE_WAS) so everybody holding it keeps it. The site's access.company
# names it, and the game lets a character on an account that holds it buy for
# the company.
for _name in FACTION_MEMBERS:
    ROLES.append((_name, 0xB08D57, False, NONE))

# THE OFFICERS A FACTION'S LEADER NAMES (#3317, Patrick, 22 Oct, page card
# q-3317-faction-category, C: "One Officer role, not Court and Steward", and
# "The Chanel for them will be called leadership since it's not a court").
# Each faction has one "<short> Officer" role, held by the members whose role
# in the faction's book has Discord Officer on it (game/gamemode/groups.ts).
# The Officers post the faction's announcements and sit in its leadership
# channel. Not hoisted, under the members, so a member who is also an Officer
# keeps the member colour.
FACTION_OFFICE_ROLES = [_s + ' Officer' for _s in FACTION_MEMBERS]
for _name in FACTION_OFFICE_ROLES:
    ROLES.append((_name, 0xA08560, False, NONE))

# Owns a business book in the game (site\server.js, businessOwner). Support
# gives it (#3317). It was made by hand; made here because a role the site
# reads and nothing creates is the Banned mistake below.
ROLES.append(('Business Owner', 0xA08C6A, False, NONE))

# Joined, and answered the rules and age questions (#3317). Member applies,
# opens tickets and asks in #travelers-questions; Playtester opens the rest.
# Member has its own group in the member list: it was set by hand, and the
# whole build of 26 Nov 2026 took it away because the plan did not have it
# (Patrick, 26 Nov: "I want it all put back and the plan updated we made
# those changes on purpose", #6961).
ROLES.append(('Member', 0x8D9682, True, NONE))

# THE ONE A BAN DEPENDS ON, and it was never created.
#
# site/server.js has keyed access off a role called Banned since it was
# written: cfg.access.banned is ['Banned'] and standing() takes everything away
# from anybody holding it. Not hoisted and grey on purpose: a ban is not a
# badge. No permissions at all, because the site is what a ban acts on.
ROLES.append(('Banned', 0x4A4A4A, False, NONE))

# The bottom two, under Banned on the live server. The bot makes both, so
# they are here for their place in the order and nothing else.
# News Pings and Updates Pings until 28 Nov 2026; the bot renamed them
# (bot_pings.py, PING_WAS).
ROLES.append(('Updates Pings',       0x8D9682, False, NONE))
ROLES.append(('Announcements Pings', 0x8D9682, False, NONE))
ROLES.append(('Roleplay Connections Pings', 0x8D9682, False, NONE))

# ROLES THIS NEVER MAKES, only puts in order.
#
# Discord makes Server Booster itself the first time somebody boosts, Patreon
# makes its own when the shop is connected in its settings, and the bot makes
# the ping roles its buttons in #welcome hand out (bot_pings.py). Creating any of them
# here would leave a second role of the same name that nothing hands out, and
# whichever of the two Discord shows is a coin toss. Nor are their
# permissions changed: the build leaves those to whatever made them. Their
# member-list group is the plan's (#3317, keep_role).
PING_ROLES = ('Updates Pings', 'Announcements Pings', 'Roleplay Connections Pings')
NOT_MADE = ('Server Booster', 'Patreon') + PING_ROLES

# Who sees every hold. The gamemaster ranks and the Loremasters run things in
# the holds, Moderators keep the talk there civil, and the council sees
# everything.
HOLD_STAFF = COUNCIL_ROLES + ('Dev', 'Gamemaster', 'Trial Gamemaster',
                              'Loremaster', 'Moderator')

# Who sees every faction's channel (#3317): the council, the gamemaster ranks
# and the Loremasters, who run and watch the stories the factions are in.
FACTION_STAFF = COUNCIL_ROLES + ('Gamemaster', 'Trial Gamemaster', 'Loremaster')

# --------------------------------------------------------------- channels --
# mode:  public       anybody talks, including somebody who has no role yet
#        read         everybody reads, the council posts
#        membersread  Member, Playtester and staff read, the council posts
#        open         Playtester and staff talk, invisible to everybody else
#        staffbump    Member and Playtester read and run no command, staff talk
#                     and run commands (#disboard: staff bump, Patrick, 12 Nov)
#        openread     everybody reads, Playtester and staff talk, start threads
#                     and run commands (#travelers-questions, Patrick, 16 Nov)
#        chatread     everybody reads, Playtester and staff talk, only staff
#                     start threads and run commands (#general-chat: somebody
#                     who has not applied sees it is alive, Patrick, 16 Nov;
#                     threads and commands staff only, Patrick, 26 Nov)
#        testersread  Playtester and staff read, the council posts
#        pathfind     the same people as open; the Playtesters category's own
#        hold         a hold's hall: its Citizen, Jarl and officers, and HOLD_STAFF
#        holdread     its announcements: those read, the Jarl, Steward, Court post
#        holdcourt    its Jarl, Steward and Court, and HOLD_STAFF
#        holdguard    its Jarl and Guards, and HOLD_STAFF
#        faction      a faction's chat: its members, Leader, Officers, FACTION_STAFF
#        factionread  its announcements: those read, the Leader and Officers post
#        factionlead  its leadership: its Leader and Officers, and FACTION_STAFF
#        staff        every staff rank talks, invisible to everybody else
#        staffread    every staff rank reads, the council posts
#        council      Owner, Co-Owner and the leads, nobody else
#        space        one staff category's ranks and the council talk
#        spaceread    that category reads, the council posts (announcements)
#        spacerules   that category reads, its lead, Owner and Co-Owner post
#
# A space mode names its category with space='Gamemasters' (STAFF_CATEGORIES).
# read_extra on a channel's line lets more roles read that one channel and no
# other (the Loremasters reading the GM event plans, #3317).
#
# THE GATE (Patrick, 12 Nov 2026, page cards q-discord-hand-given-member and
# q-discord-readback, A; widened 16 Nov 2026: "keep those avaialble but than
# lock the #apply channels untill they accept the rules and get the #member
# role than once they do that they can apply than once approved they can
# chat in general chat"; narrowed 26 Nov 2026, page card q-6961-open-reading:
# "#Rules, #welcome-travelers, and #general all read only this is in on
# purpose so they read and agree to the rules first"). Somebody who joins
# reads #rules, #welcome-travelers and #general-chat, and talks in none of
# them. Reacting to the bot's message in #rules gives
# Member (bot_rules_gate.py, #5841), and the reaction is the record that
# they accept the rules and are 18 or over. Member reads the rest of Start
# Here, Information and the Roleplay Guide, applies, opens tickets and asks
# in #travelers-questions. Playtester, given when a
# playtest application is approved, opens everything else that is not staff.
# Staff see their own space and Staff, and the council sees every space. From
# #3317 (22 Oct) until then somebody with no role saw Start Here, Tickets and
# Applications, and Member was given by hand.
#
# THE BUILD SETS EVERY PLANNED CHANNEL'S OVERWRITES TO ITS MODE (#3317). Until
# #3317 a mode reached only a channel the build made, so the live server
# drifted from the plan wherever a channel was gated by hand, and nothing said
# so. Now every category and channel named here gets exactly the overwrites its
# mode gives, on every run; an overwrite for one member that is not the bot is
# kept as it is. -Check says which would change, and -Audit says how.
#
# key is what the words in content.py point at, so a channel can be renamed
# without every mention of it going stale.
#
# post is the words the build writes in a read only channel, and makes that
# channel a doc: it keeps a changelog (DOCS in content.py, check_docs below).
#
# was lists (category, name) pairs the channel used to be. A channel missing
# from its place is looked for there first and renamed or moved, never made a
# second time, so its id, history, pins and posts go with it (#3317: the bot
# finds #dev-test-tasks by id, and the Testing forums by name).
#
# make=False means the channel is in the plan and is never created: the plan
# is what prune keeps, so this is how a channel that has been deleted on
# purpose stays deleted without becoming something prune would delete the
# next one of its name.
#
# THE CATEGORY A CHANNEL IS IN IS PART OF ITS NAME HERE. A channel is matched
# by name inside the category this names, so a channel dragged into another
# category by hand looks missing and the next run brings it back by its was
# line, or makes a second one when it has none. That is how the live server
# ended up with two #game-rules once.


def _space(cat, extra=()):
    """The four channels every staff space has (#3317): its announcements,
       which that category reads and the council posts in; its rules; its
       chat; and its voice room. extra goes between the rules and the chat."""
    c = space_of(cat)
    name, prefix = c[1], c[2]
    return ([
        dict(kind='text', name=prefix + '-announcements', mode='spaceread', space=name,
             topic='Announcements for %s. The council posts here.' % name),
        dict(kind='text', name=prefix + '-rules', mode='spacerules', space=name,
             key=prefix.upper() + 'RULES', post=True,
             topic='How %s works. %s, Owner and Co-Owner post here.' % (name, c[3])),
    ] + list(extra) + [
        dict(kind='text', name=prefix + '-chat', mode='space', space=name,
             topic='Talk between %s.' % name),
        dict(kind='voice', name=_SPACE_VOICE.get(name, name + ' Voice'),
             mode='space', space=name, was=_SPACE_VOICE_WAS.get(name, ())),
    ])


# A staff space's voice room is "<space> Voice", but for these. Support's is
# Support Staff, since the Support voice in that category is the public one
# people come to for help (Patrick, 22 Oct).
# Loremasters' is Lore Voice, its name from before the category was renamed
# from Lore (Patrick, 29 Nov 2026, page card q-discord-loremasters, A: the
# category had the public #lore's name).
_SPACE_VOICE = {'Gamemasters': 'GM Voice', 'Support': 'Support Staff',
                'Loremasters': 'Lore Voice'}
_SPACE_VOICE_WAS = {'Support': (('Support', 'Support Voice'),)}


# Every Loremaster reads these three (#3317, 10b): the plans before an event
# and the summaries after it, so a scene stays inside the lore.
LORE_READS = ('Loremaster',)

PLAN = [
 ('Start Here', [
   dict(kind='text',  name='rules',       key='RULES',    mode='read',
        topic='Seven rules. Read them.', post=True),
   dict(kind='text',  name='welcome',     key='WELCOME',  mode='membersread',
        topic="Start here.", post=True),
   dict(kind='text',  name='start-here',  key='START',    mode='membersread',
        topic="How to actually get in and play.", post=True),
   # These three moved here by hand on 28 Nov 2026, 4:05 PM MT, and Patrick
   # wants his hand edits in the plan (page card q-6961-restore-hand-edits:
   # "I want it all put back and the plan updated we made those changes on
   # purpose"). Each keeps its mode, so who sees and talks there is as it was.
   # They sit as the live sidebar has them. #disboard was last, and is at
   # the bottom of Out of Character since (q-discord-disboard, A).
   #
   # Where a playtester picks the holds whose categories they see, as many
   # as they like (#7053). The bot posts the buttons. It was the top of The
   # Holds, which went when each hold got a category of its own (#3317), then
   # in In Character.
   dict(kind='text', name='choose-your-hold', key='CHOOSE', mode='testersread',
        topic="Press a hold below to open its channels, and again to close "
              "them. Pick as many as you like.",
        was=(('In Character', 'choose-your-hold'), ('The Holds', 'choose-your-hold'))),
   # Where the join cards go, and what the server's system channel points at.
   # JOIN gives the bot Attach Files here as well (JOIN_BOT_NEEDS, #2341).
   # The bot finds it by this name (JOIN_CHANNEL), so it keeps it.
   # Everybody reads it, so the Disboard invite, which lands here, lands
   # somewhere a newcomer can see. Nobody talks here, Members included: it
   # is where new people arrive, and talk is for #general-chat (Patrick,
   # 12 Nov).
   dict(kind='text',  name='welcome-travelers', key='JOIN', mode='read',
        topic='A card for everybody who joins, posted by the bot. React to the '
              'rules in <#RULES> for the Member role.',
        was=(('Out of Character', 'welcome-travelers'),
             ('Thornswood', 'welcome-travelers'))),
   # Somebody who has not applied yet asks here: everybody reads it, a
   # Member asks, Playtester and staff answer (Patrick, 16 Nov 2026: "what
   # would we name the channel they can post in?", then
   # "travelers-questions"). Asking takes Member, the rules accepted.
   dict(kind='text',  name='travelers-questions', key='QUESTIONS', mode='openread',
        extra_roles=('Member',),
        topic='Questions before you apply, or about anything you have read so '
              'far. Ask here and staff will answer.',
        was=(('Out of Character', 'travelers-questions'),)),
 ]),
 # Help and reports, for anybody, under Start Here where a newcomer looks
 # (#3317, q-3317-ticket-split, A). Support answers help, Moderation reports.
 ('Tickets', [
   dict(kind='text', name='report-a-problem', key='PROBLEMS', mode='membersread',
        topic='Report a game, launcher or website problem to the development team.'),
   dict(kind='text', name='tickets', key='TICKETS', mode='membersread',
        topic='Choose help, reporting, or an application. Your ticket thread is private.'),
 ]),
 # RENAMED 28 Nov 2026, before the wipe of 29 Nov (Patrick: "News needs
 # changed to Updates, News pings to Updates pings, Updates needs changed to
 # Announcements and Updates pings needs changed to Announcements pings").
 # #updates became #announcements first, by hand at 4:08 PM MT that day,
 # which opened it to everybody and let Gamemasters and Loremasters post in
 # it; the plan has it so. #news is #updates since. Each keeps its id, so
 # the bot still finds the release channel by news-channel.txt; it finds
 # #announcements by this name (bot_restarts.py). The keys stay NEWS and
 # UPDATES, which content.py and the bot use, so nothing that points at
 # either channel by key changes. They sit in the order the live sidebar
 # has them, #updates first; change_places renames #updates to
 # #announcements before #news takes that name (renames_first).
 ('Information', [
   # Everybody reads it, like #announcements, so somebody who has not
   # reacted to the rules yet sees the game changing (Patrick, page card
   # q-layout-updates-open, A, 29 Nov 2026).
   dict(kind='announce', name='updates',  key='NEWS',     mode='read',
        topic='What changed, every time it changes.', post=True,
        was=(('Information', 'news'),)),
   dict(kind='text',  name='announcements', key='UPDATES', mode='read',
        extra_roles=('Gamemaster', 'Loremaster'),
        topic="Announcements, restarts and outages. Check here before asking "
              "why you can't connect.",
        was=(('Information', 'updates'),)),
   dict(kind='text',  name='faq',         key='FAQ',      mode='membersread',
        topic='Read this before you ask.', post=True),
 ]),
 # The rules of play and the world, read only, each with its changelog
 # (#3317). Both were in the talk categories before.
 ('Roleplay Guide', [
   dict(kind='text',  name='game-rules',  key='GAMERULES', mode='membersread',
        topic='How roleplay works here. Nine rules, and what we let slide.',
        post=True, was=(('Thornswood', 'game-rules'), ('In Character', 'game-rules'))),
   # Loremasters post the world's own documents here as well, a Jarl's
   # writ and the like (#6962, Patrick, 26 Nov 2026: "I would have to make
   # you a lore master since that is technically lore"). Everybody else
   # reads, and the council posts the words above them.
   dict(kind='text',  name='lore',        key='LORE',     mode='membersread',
        topic='4E 205. Skyrim after the Civil War and Dragon Crisis.', post=True,
        extra_roles=('Loremaster',),
        was=(('In Character', 'lore'),)),
   # The faction guide follows lore/factions.md, with its own changelog.
   dict(kind='text',  name='factions',    key='FACTIONS', mode='membersread',
        topic='Factions of Skyrim in 4E 205. Background and character ideas.',
        post=True),
   # A guide with its discussion under it: how the server grows and how its
   # economy works. It was in Out of Character, between #media and
   # #suggestions, and sits with the other guides since (Patrick, 29 Nov
   # 2026, page card q-discord-progression-guide, A). Its mode is its own,
   # so everybody still talks in it.
   dict(kind='text',  name='server-progression-and-economy', key='ECONOMY', mode='open',
        post=True, post_prefix='# Server progression and economy',
        topic='How the server grows and how its economy works: what you have '
              'seen, and what you would change. Ideas go in <#SUGGESTIONS>.',
        was=(('Out of Character', 'server-progression-and-economy'),
             ('Thornswood', 'server-progression-and-economy'))),
 ]),
 # Where somebody applies, before they have anything (#3317, page card
 # q-3317-ticket-split, A). One channel a kind of application, each with
 # bot.py's panel for only its kinds (TICKET_DESKS), and the private threads
 # open off it. They were all in #tickets-and-applications, one dropdown of
 # ten. Closed tickets are written in #ticket-log in Staff.
 ('Applications', [
   dict(kind='text',  name='apply-to-playtest', key='PLAYTEST', mode='membersread',
        topic='How you get into the world. Pick the application below.'),
   dict(kind='text',  name='apply-for-a-seat',  key='SEATS',    mode='membersread',
        topic='High King, Jarl and Faction Leader, answered in character. Only open seats are listed.'),
   dict(kind='text',  name='apply-for-staff',   key='JOBS',     mode='membersread',
        topic='Gamemaster, Loremaster, Moderator, Dev and Content Creator.'),
 ]),
 # Out of character. It was the Thornswood category. #general-chat is the one
 # general: it was #general until Patrick renamed it. Its topic was written by
 # hand and sent bug reports to a channel deleted since, which Discord showed
 # as #unknown (Patrick, 23 Oct, #3317), so the plan sets it now, in his words
 # with the channels named by key.
 ('Out of Character', [
   # Everybody reads it and does not post, so somebody who has not applied
   # sees the server is alive; Playtester and staff talk (Patrick, 16 Nov
   # 2026: "once approved they can chat in general chat").
   dict(kind='text',  name='general-chat', key='GENERAL', mode='chatread',
        topic="Out of character chat for everyone. Talk Thornswood, Skyrim, or "
              "whatever's on your mind, and keep it friendly. Bug reports go in "
              "<#RESULTS>, screenshots and clips go in <#MEDIA>.",
        was=(('Thornswood', 'general-chat'),)),
   dict(kind='text',  name='media',       key='MEDIA',    mode='open',
        topic='Screenshots and clips. Talk about one in a thread under it.',
        was=(('Thornswood', 'media'),)),
   dict(kind='forum', name='suggestions', key='SUGGESTIONS', mode='open',
        topic=C.SUGGEST_TOPIC, was=(('Help', 'suggestions'),)),
   dict(kind='text', name='roleplay-connections', mode='chatread',
        extra_roles=('Member',),
        topic='Find people to plan scenes, character ties, and roleplay before joining the game.'),
   # Where the Disboard listing is bumped. It was #say-hello until Patrick
   # renamed it #dishboard on 10 Nov 2026, and #disboard by 12 Nov (the audit
   # of 12 Nov found it so). Members read it, staff bump (Patrick, 12 Nov).
   # It was the last of Start Here, right under the rules a newcomer reads,
   # and is the last text channel here since (Patrick, 29 Nov 2026, page card
   # q-discord-disboard, A).
   dict(kind='text',  name='disboard',    key='BUMP',     mode='staffbump',
        topic='Disboard bumps.',
        was=(('Start Here', 'disboard'), ('Start Here', 'dishboard'),
             ('Start Here', 'say-hello'))),
   # Made by hand for the music bot, and found by the audit of 22 Oct
   # (#3317). Named so -Prune leaves it; never made here. It was in Voice.
   dict(kind='text',  name='jukebox',     mode='open', make=False,
        topic='Music bot commands go here. Jockie Music plays in the voice room '
              'you are in.',
        was=(('Voice', 'jukebox'),)),
   # Somewhere to talk and somewhere to be idle, from the Voice category,
   # which Patrick retired on 22 Oct (#3317): each voice room now sits with
   # what it is for. Proximity voice is in the launcher, so these are for
   # before, after, and whoever is not in the world.
   dict(kind='voice', name='General',     mode='open', was=(('Voice', 'General'),)),
   dict(kind='voice', name='AFK',         key='AFK', mode='open', was=(('Voice', 'AFK'),)),
   # Both gone from the server, and still named here so prune leaves anything
   # of either name alone. content.py points at them, and post() turns a
   # mention of a channel that is not there into plain words.
   dict(kind='forum', name='bugs',        key='BUGS',     mode='open',
        topic=C.BUGS_TOPIC, make=False),
   dict(kind='text',  name='logs-and-crashes', key='LOGS', mode='open',
        topic='Drag the log in. Explain it after.', make=False),
 ]),
 ('In Character', [
   # Made by The Infamous Storyteller on 28 Nov 2026 for the laws and the
   # lore written in the world, and kept here (Patrick, 29 Nov, page card
   # q-kingdom-lawspeakers, A). Its topic is the one it was given; its tags
   # are set by hand and the plan leaves them alone. They renamed it from
   # #lawspeakers-log to #lawspeakers-saga on 29 Nov at 11:20 AM MT, and the
   # plan keeps their name.
   # read: the audit prints each of its posts in full (#7523), so the
   # Storyteller's laws can be brought into the formatted posts and the laws
   # index from the live server, without anybody pasting them.
   # index: the bot keeps one post of its own with that title, listing every
   # other post by its tags (Patrick, 29 Nov, A on the Discord organization
   # cards, #7535; law_index_text). It is the forum's one pinned post: a
   # post pinned there by hand is unpinned and kept (Patrick, 25 Dec 2026).
   dict(kind='forum', name='lawspeakers-saga', mode='open', read=True,
        index='Index of the laws',
        topic='this forum is for IC documents, namely laws and lore',
        was=(('In Character', 'lawspeakers-log'),)),
   dict(kind='forum', name='character-introductions', key='CHARS', mode='open',
        topic='Who are you playing? One post each.'),
   dict(kind='forum', name='tales',       key='TALES',    mode='open',
        topic='What happened out there. One post per story.'),
   dict(kind='text',  name='rp-appreciation', key='APPREC', mode='open',
        topic='Somebody played a blinder. Say so.'),
   dict(kind='text',  name='graveyard',   key='GRAVE',    mode='open',
        topic='They had it coming. Probably.'),
 ]),
 # THE KINGDOM OF SKYRIM (Patrick, 29 Nov 2026: "the kingdom category is for
 # the Kingdom court and stuff"; each hold keeps its own category). Made by
 # hand on 28 Nov with no permissions, so anybody could see all of it. The
 # plan keeps its three channels, by name and id, and hides all of it from
 # everybody but staff for now (Patrick, 29 Nov 2026, 9:36 AM: "Make all of
 # it hidden for now actually"; the High King's seat in #apply-for-a-seat
 # stays open: "Now the apply seat not hidden"). Who reads and posts once it
 # opens is on his page cards q-kingdom-high-king (B) and q-kingdom-stewards
 # (A: Jarls only in the court).
 ('Kingdom of Skyrim', [
   dict(kind='text', name='kingdom-announcements', mode='staff',
        topic='What the High King and the Jarls want all of Skyrim to know. In character.'),
   dict(kind='text', name='skyrim-court', mode='staff',
        topic='The High King and the Jarls of Skyrim. In character.'),
   dict(kind='voice', name='Kingdom of Skyrim', mode='staff'),
 ]),

] + [
 # A CATEGORY PER FACTION (#3317, Patrick, 22 Oct: "Factions are supposed to
 # have their own invidual categories like the holds", and "their own
 # announcements, vcs, faction leaderships channels"; page card
 # q-3317-faction-category, C: one Officer role, and "The Chanel for them will
 # be called leadership since it's not a court"). In character, all of it:
 #   announcements  its members read; the Leader and Officers post
 #   the chat       everybody in the faction, moved here from Factions by name
 #   leadership     the Leader and Officers
 #   voice          everybody in the faction, moved here from Factions
 # FACTION_STAFF sees every faction. The Factions category they were all in,
 # and the seats channels their Leaders' buttons were in, are retired.
 (_f, [
   dict(kind='text', name=faction_slug(_f) + '-announcements', mode='factionread',
        faction=_f, topic='What the Leader and the Officers of %s want every '
                          'member to know. In character.' % _f),
   dict(kind='text', name=faction_slug(_f), mode='faction', faction=_f,
        topic='%s: its members and its Leader. In character.' % _f,
        was=(('Factions', faction_slug(_f)),)),
   dict(kind='text', name=faction_slug(_f) + '-leadership', mode='factionlead',
        faction=_f, topic='The Leader and the Officers of %s. In character.' % _f),
   dict(kind='voice', name=_f, mode='faction', faction=_f, was=(('Factions', _f),)),
 ])
 for _f in FACTIONS
] + [
 # A CATEGORY PER HOLD (#3317, Patrick, 22 Oct: "The Holds also need a guards
 # and court channel for the Guards and court members. Each hold needs an
 # announcement channel for the Hold that Jarls of that Hold and the court can
 # post to for needed IC info"; page cards q-3317-hold-layout A and
 # q-3317-hold-office-access A). In character, all of it:
 #   announcements  its citizens and officers read; the Jarl, Steward and
 #                  Court post
 #   the hall       the hold's own channel, today's, moved here by name
 #   court          the Jarl, Steward and Court
 #   guard          the Jarl and the Guards
 # HOLD_STAFF sees every hold.
 (_h, [
   dict(kind='text', name=hold_slug(_h) + '-announcements', mode='holdread',
        hold=_h, topic='What the %s and the court of %s want every citizen '
                       'to know. In character.' % (seat_title(_h), _h)),
   dict(kind='text', name=hold_slug(_h), key='HOLD_' + hold_slug(_h).upper().replace('-', '_'),
        mode='hold', hold=_h, topic=C.HOLD_TOPICS[hold_slug(_h)],
        was=(('The Holds', hold_slug(_h)),)),
   dict(kind='text', name=hold_slug(_h) + '-court', mode='holdcourt', hold=_h,
        topic='The %s, the Steward and the court of %s. In character.' % (seat_title(_h), _h)),
   dict(kind='text', name=hold_slug(_h) + '-guard', mode='holdguard', hold=_h,
        topic='The %s and the guards of %s. In character.' % (seat_title(_h), _h)),
   # The court's voice room (Patrick, 22 Oct), for the same people as
   # #<hold>-court.
   dict(kind='voice', name=_h + ' Court', mode='holdcourt', hold=_h),
 ])
 for _h in HOLDS
] + [
 # The playtesters' own space (#3317, Patrick: "a category for playtester
 # following the same pattern as the staff ones just rembering playtesters
 # arent staff"). It was Testing, renamed with its channels so nothing is made
 # twice. The bot finds #test-tasks, #test-findings and #known-issues by these
 # names (bot.py, the testing channels section), so they keep them; Test-Tasks
 # was the forum's name with capitals, since 11 Oct a forum of test tasks, one
 # thread each, tagged Main since #2276.
 ('Playtesters', [
   dict(kind='text',  name='playtester-announcements', mode='testersread',
        topic='Announcements for playtesters. The council posts here.'),
   dict(kind='text',  name='playtester-rules', key='TESTERRULES', mode='testersread',
        topic='How playtesting works here.', post=True),
   dict(kind='forum', name='test-tasks',   key='TESTS',   mode='pathfind',
        topic='One thread per test task, tagged Main.',
        was=(('Testing', 'Test-Tasks'), ('Testing', 'test-tasks'))),
   dict(kind='text',  name='known-issues', key='KNOWN',   mode='pathfind',
        topic='Known issues the team is working on. Kept by the bot.',
        was=(('Testing', 'known-issues'),)),
   dict(kind='forum', name='test-findings', key='RESULTS', mode='pathfind',
        topic='Pass, fail, and what went wrong.',
        # The five area tags, the names bot_test_filters.TEST_AREAS gives
        # (test-9530 holds the two the same): Apply-Discord.ps1 sends this
        # file to the box without the bot's modules, so it cannot import them.
        tags=('Launcher', 'Installer', 'Discord', 'Website', 'In-Game'),
        was=(('Testing', 'test-findings'),)),
   dict(kind='text',  name='playtest-sessions', mode='pathfind',
        topic='Call a session and say you are coming.'),
   dict(kind='text',  name='playtester-chat', mode='pathfind',
        topic='Talk about testing: what you are trying and what you found.'),
   dict(kind='voice', name='Playtester Voice', mode='pathfind',
        was=(('Testing', 'play-testing'),)),
 ]),
 # What every staff member shares, and the council's own two channels.
 ('Staff', [
   # The staff #news, renamed so it is not taken for the public #news in
   # Information, which carries the key and the release webhook. It was
   # #staff-announcements from #3317 until Patrick named it #staff-news on
   # 15 Nov 2026, so the staff pair matches the public one: #staff-news
   # beside #news (releases: a dev release here by the id in
   # dev-channel.txt, a main one in #news), #staff-updates beside #updates
   # (restarts: a dev one in #staff-updates, a live one in #updates).
   dict(kind='announce', name='staff-news', mode='staffread',
        topic='Every dev release, and announcements for every staff member. '
              'The council posts here.',
        was=(('Staff', 'news'), ('Staff', 'staff-announcements'))),
   dict(kind='text',  name='council-decisions', mode='staffread',
        topic='Every council decision, with its date. The council posts here.'),
   # Where staff status updates go (Patrick, 11 Oct), and where the bot says
   # the watchdog's messages and the sessions that went wrong, by the id in
   # staff-channel.txt (#2501). Made by hand, so never made here.
   dict(kind='text',  name='staff-updates', mode='staff', make=False,
        topic='Only what every staff member must act on: a restart, an outage, '
              'or a change to how staff work. The bot and the watchdog post here.'),
   dict(kind='text',  name='council',       mode='council',
        topic='The council: Owner, Co-Owner and the leads.'),
   dict(kind='text',  name='staff-general', mode='staff',
        topic='Nobody else can see this.'),
   # Where the bot writes closed tickets, and where it puts a whole ticket,
   # reports included, when the private thread will not open. Every kind of
   # ticket lands here, so it is the council's: the people who read every
   # kind (#3317; page card q-3317-ticket-log). Never all staff, so a report
   # about somebody never lands in front of them, and Content Creator never
   # reads an application (bot.py, private_channel_ok). bot.py's TICKET_LOG
   # answers to ticket-log and tickets, and checks the permissions.
   dict(kind='text',  name='ticket-log',    mode='council',
        topic='Every ticket that gets closed, with a link back to it, and any '
              'ticket whose private thread would not open. The council only.',
        was=(('Applications', 'tickets'),)),
   dict(kind='voice', name='Staff Room',    mode='staff'),
   # Gone from the server. Named here so prune leaves them alone, never made
   # again: #staff-updates, #staff-general and #dev-test-results carry all
   # three now.
   dict(kind='text',  name='dev-notes',     mode='staff', make=False,
        topic='What we’re on, and what broke doing it.'),
   dict(kind='text',  name='deploys',       mode='staff', make=False,
        topic='Every ship and restart lands here.'),
   dict(kind='text',  name='reports',       mode='staff', make=False,
        topic='Reports about people. Staff only.'),
 ]),
 # The staff spaces (#3317), one per category, each the same shape: its
 # announcements, its rules, its chat and its voice room, and the working
 # channels that category needs.
 #
 # Gamemasters is the first of them (#2519): Djinn's layout of 15 Oct,
 # confirmed on 17 Oct, with #gm-discipline kept from the 14 Oct list. Nothing
 # public goes in here: a public scene listing goes in the Discord's Events
 # channel. Moderators are in it by that layout (SPACE_GUESTS). GM Rules v1.0
 # is pinned in #gm-rules by hand and its text is not in this repository yet
 # (#2519), so #gm-rules has no post here. #gm from the 14 Oct list is named
 # with make=False, so prune leaves it alone and nothing makes it again.
 ('Gamemasters', [
   dict(kind='text',  name='gm-announcements',   mode='spaceread', space='Gamemasters',
        read_extra=LORE_READS,
        topic='Announcements for Gamemasters. The council posts here.'),
   dict(kind='text',  name='gm-rules',           mode='spacerules', space='Gamemasters',
        topic='The GM Rules. Lead Gamemaster, Owner and Co-Owner post here.'),
   dict(kind='text',  name='gm-event-plans',     mode='space', space='Gamemasters',
        read_extra=LORE_READS,
        topic='What an event will be, before it runs. Loremasters read it.'),
   dict(kind='text',  name='gm-scene-summaries', mode='space', space='Gamemasters',
        read_extra=LORE_READS,
        topic='What happened in a scene you ran, after it ends.'),
   dict(kind='text',  name='gm-chat',            mode='space', space='Gamemasters',
        topic='Planning, handoffs and questions between gamemasters.'),
   dict(kind='text',  name='gm-suggestions',     mode='space', space='Gamemasters',
        topic='Ideas for scenes, events and how we run them.'),
   dict(kind='text',  name='gm-discipline',      mode='space', space='Gamemasters',
        topic='Reprimands, punishments and bans only. Nothing else.'),
   dict(kind='text',  name='aetherial-prayers', mode='space', space='Gamemasters',
        topic='In-character prayers from shrines for the Aetherials to take up.'),
   dict(kind='voice', name='GM Voice',           mode='space', space='Gamemasters'),
   dict(kind='text',  name='gm',                 mode='space', space='Gamemasters',
        make=False),
 ]),
 ('Loremasters', _space('Loremasters')),
 ('Moderation', _space('Moderation')),
 # Support's space, and the voice room people come to for help: Help Voice
 # until Patrick moved it here and named it Support on 22 Oct (#3317). It is
 # open to everybody the old one was; the staff room is Support Staff.
 ('Support', [
   dict(kind='voice', name='Support', mode='open',
        was=(('Voice', 'Help Voice'), ('Help', 'Support'))),
 ] + _space('Support')),
 ('Content', _space('Content')),
 # Dev holds the dev test tasks and results, moved out of Staff by id
 # (Patrick, 22 Oct: "the tasks and finings under staff will go under the new
 # dev category and the others stay"). #dev-test-tasks is made by the bot's
 # one-time `python bot.py --setup-channels --apply`, which finds it by id
 # from then on, never by this: named here so a run moves it, -Prune leaves
 # it, and no run makes a second one. The topic is the bot's DEV_TOPIC.
 ('Dev', _space('Dev', [
   dict(kind='forum', name='dev-test-tasks', mode='space', space='Dev', make=False,
        was=(('Staff', 'dev-test-tasks'),),
        topic='Test tasks someone on dev has to measure, from the board. Kept '
              'by the bot: a post goes when its issue closes as fixed or its '
              'test task no longer says Server: Dev.'),
   # dev-test-findings on the live server (the audit of 22 Oct, #3317), the
   # same word as #test-findings; dev-test-results is the name it was planned
   # under and is answered to as well.
   dict(kind='forum', name='dev-test-findings', mode='space', space='Dev',
        topic='Pass, fail, and what went wrong, for the test tasks in '
              '#dev-test-tasks.',
        was=(('Staff', 'dev-test-findings'), ('Staff', 'dev-test-results'))),
   # The developers' lines to each other: an edit to one of the six shared
   # files coming, the dev feed taken. They moved out of #staff-updates,
   # which is for what every staff member must act on (Patrick, 22 Oct).
   dict(kind='text',  name='dev-coordination', mode='space', space='Dev',
        topic='Developers only: a shared file being edited, the dev feed '
              'taken. Say it here before you do it.'),
 ])),
]

# THE SIDEBAR'S ORDER, as Patrick has it on the live server (page card
# q-6961-restore-hand-edits: "I want it all put back and the plan updated we
# made those changes on purpose"; the audit of 29 Nov 2026 listed it): the
# public categories down to In Character, then the staff spaces with Dev
# after Staff, then the Kingdom of Skyrim, the factions and the holds. Each
# block above is written where it reads best; this puts them in that order.
SPACES_ORDER = ('Playtesters', 'Staff', 'Dev', 'Gamemasters', 'Loremasters',
                'Moderation', 'Support', 'Content')


def _sidebar(plan):
    names = [c for c, _ in plan]
    head = names[:names.index('In Character') + 1]
    order = head + list(SPACES_ORDER) + ['Kingdom of Skyrim'] + list(FACTIONS) + list(HOLDS)
    if sorted(order) != sorted(names):
        raise ValueError('SPACES_ORDER and PLAN name different categories')
    specs = dict(plan)
    return [(c, specs[c]) for c in order]


PLAN = _sidebar(PLAN)

# Categories renamed in place (#3317), so a run renames the old one instead of
# making a second. Help was emptied into Out of Character and Voice, Voice
# into Out of Character and Support, and Factions into a category per faction
# (Patrick, 22 Oct): an empty category named in RETIRED_CATEGORIES goes under
# -Prune and only then.
CATEGORY_WAS = {
    'Out of Character': ('Thornswood',),
    'Playtesters': ('Testing',),
    'Loremasters': ('Lore',),
}
RETIRED_CATEGORIES = ('Help', 'The Holds', 'Voice', 'Factions')

# The gate each category has. A category's channels carry their own modes;
# this is the category's own, which the build sets and the audit reads. A
# staff space's category is gated as its space (category_mode).
CATEGORY_MODE = {
    'Start Here': 'public',
    'Tickets': 'membersread',
    'Applications': 'membersread',
    'Information': 'membersread',
    'Roleplay Guide': 'membersread',
    'Out of Character': 'open',
    'In Character': 'open',
    'Kingdom of Skyrim': 'staff',
    'Playtesters': 'pathfind',
    'Staff': 'staff',
}

# Who else talks in one staff space. Moderators are in the Gamemasters space by
# Djinn's layout of 15 Oct (#2519).
SPACE_GUESTS = {'Gamemasters': ('Moderator',)}

# ----------------------------------------------------------------- engine --
# Only what is actually used. Asking for message_content as well made Discord
# refuse the whole connection, because it is a privileged intent that is off by
# default and nothing here reads a message's text: the bot posts, and deletes
# its own posts by author id.
# It logs in with the bot's token, so it trusts what the bot trusts: the
# bot's roots alone, never the machine's stores, which on the box hold an
# emSign root (#3111, #3604). The roots are made at login.
client = trust.client_class()(intents=discord.Intents(guilds=True, members=True))
made, kept, failed = [], [], []


# Channels an earlier version of this made and this one does not want. Named
# rather than worked out, so moving one somewhere else does not save it.
RETIRED = [
    'tech-help', 'looking-for-group', 'off-topic', 'downloads',
    # known-issues was retired here once, and came back on 11 October as the
    # bot's list of open findings (Testing above), so it is not in this list.
    'links-and-credits',
    'Small Table', 'The Longhouse', 'Away',
    # #media does the job of both of these, and the bot channel was never used.
    'screenshots', 'clips', 'bot-commands',
    'The Bannered Mare', 'The Road',
    # Deleted in the channel cleanup and replaced by #test-tasks, which is a
    # new channel rather than this one renamed. Here so a re-run of this
    # script does not make it again.
    'test-these',
    # The text channel Test-Tasks was until 11 Oct, with the Live smoke
    # checklist of early October. Deleted by Patrick's choice (#3317, page
    # card q-3317-old-archives, B): the board and the #test-tasks forum have
    # what is still open.
    'test-tasks-archive',
    # The one ticket channel of before the split, and the closed ticket log
    # from before #ticket-log. Both deleted by Patrick's choice (#3317, page
    # card q-3317-ticket-split, A). -Prune leaves a channel with a thread
    # still open in it (open_threads), so no open ticket goes with it.
    'tickets-and-applications', 'get-help', 'report-someone',
    # Every Jarl and faction Leader with the council, and the one faction
    # panel, until each faction got its own category and seats channel
    # (#3317, page card q-3317-faction-category).
    'seats',
] + [
    # The faction Leaders' buttons: people join and leave a faction in the
    # game only (Patrick, 21 Dec 2026).
    faction_slug(_f) + '-seats' for _f in FACTIONS
]

# NEVER DELETED, by prune or by anything else in here.
#
# Patrick's channels, the ones with his words and his people's posts in them.
# Every one of them is in PLAN as well, which is what keeps prune off them,
# and they are named again here because the cost of the plan being wrong once
# is somebody's channel. This list wins over RETIRED and over the plan: a name
# in both is kept.
#
# Added 2 October after a run made channels again that had been moved or
# renamed, and -Prune was one keystroke from taking the originals with it.
KEEP = (
    'general-chat', 'welcome-travelers', 'travelers-questions',
    'server-progression-and-economy',
    'play-testing', 'suggestions', 'dev-test-results', 'dev-test-findings',
    'test-results', 'test-tasks', 'jukebox',
    'test-findings', 'known-issues', 'dev-test-tasks',
    # Where staff status updates go (Patrick, 11 Oct), and where the bot says
    # the watchdog's messages and the sessions that went wrong, by the id in
    # staff-channel.txt. Not in PLAN, so without this a run would list it as
    # no longer in the plan and -Prune would delete it (#2501).
    'staff-updates',
    # Gamemasters category (#2519). Named so -Prune cannot take them.
    'gm-rules', 'gm-scene-summaries', 'gm-chat', 'gm-suggestions',
    'gm-discipline', 'gm voice', 'gm',
    # Their names from before #3317, and the channels #3317 renamed them to.
    # #tickets, the old closed ticket log, is not here any more: Patrick's
    # page card q-3317-ticket-split deletes it (RETIRED).
    'ticket-log', 'staff-announcements', 'staff-news', 'playtester voice',
    'news', 'help voice', 'support', 'council', 'council-decisions',
    # The release channel and the announcements since 28 Nov 2026, #news and
    # #updates before.
    'updates', 'announcements',
    # Made by hand on 28 Nov 2026 and kept by Patrick's page cards of 29 Nov.
    'lawspeakers-saga', 'lawspeakers-log', 'kingdom-announcements', 'skyrim-court',
    'Kingdom of Skyrim',
) + tuple(
    # The in-world roles (#2551, Patrick, 15 Oct: the office roles go in the
    # never-delete list). The only role this script deletes is an empty one
    # under a name the plan renamed (drop_old_role); these are named so that
    # nothing ever takes one of them. A role holds who is in
    # an office, and deleting one empties that office in the game as well.
    [HIGH_KING] + list(JARLS) + ['Citizen of ' + _h for _h in HOLDS] +
    OFFICE_ROLES + list(FACTION_LEADERS) + list(FACTION_MEMBERS) + FACTION_OFFICE_ROLES
)


def refused(e):
    """Discord's answer to a request it turned down, for the "did not
       manage" list: the status and its own words."""
    return ('%s %s' % (getattr(e, 'status', ''), getattr(e, 'text', '') or e)).strip()


def say(mark, what):
    print('  %-9s %s' % (mark, what))


# THE BOT'S OWN WAY IN, in every channel that shuts everybody else out.
#
# To Do List 223, "The bot is invited with Administrator and keeps it", and
# since #3317 it does for good (Patrick, 22 Oct 2026). These overwrites stay so
# that a server whose bot role loses it still works, and the audit says so.
# Administrator overrides every channel overwrite, and that is the only
# reason the bot can see the staff channels, the channels behind Member and
# the holds, and post in the read only ones: nothing below ever named it.
# Without Administrator the @everyone deny lands on the bot too, since
# nothing here gives it Member, a staff role or a hold. The trouble alerts
# and the watchdog's messages, both in #staff-updates (bot.py, TROUBLE_ID,
# WATCH_ID and staff-channel.txt), go quiet, the hold panel cannot be posted
# in #choose-your-hold, and -Posts can no longer write the rules, welcome,
# news and faq posts.
#
# So the bot gets an overwrite for itself as a member, the way bot.py's
# log_channel already makes #ticket-log. Discord applies a member's own
# overwrite last, after @everyone and every role, so it wins over the deny.
# Three permissions and no more: see the channel, post in it, and read
# back what is there, which is how post() finds its old messages to delete.
# The build itself still wants Administrator, because it makes the Owner and
# Dev roles with Administrator on them and Discord refuses that from a bot
# which does not hold it.
BOT_NEEDS = ('view_channel', 'send_messages', 'read_message_history')

# And two more in the channel bot.py opens its ticket threads in. The read
# mode that channel has in PLAN denies @everyone Send Messages in Threads, and
# the live one was gated by hand, so without Administrator the bot could open
# a private thread there and then not write the ticket into it. A thread takes
# its permissions from the channel it is in, so the bot's role having them
# server wide is not enough once the channel's @everyone deny lands on it.
TICKET_BOT_NEEDS = BOT_NEEDS + ('create_private_threads',
                                'send_messages_in_threads')

# What a role named in a channel's extra_roles gets there: the same three the
# talk overwrite below hands a staff role, and nothing else.
TALK_NEEDS = ('view_channel', 'send_messages', 'read_message_history')


# And one more in the channel the join cards go to (#2341). The card is a
# picture sent as a file (bot.py, on_member_join), the one thing the bot
# attaches anywhere, and posting a file needs Attach Files in that channel.
# The three above were all this channel's overwrite named, so once
# Administrator came off the bot's role (#455) the card depended on the
# role's server-wide bits and the channel's @everyone overwrite both letting
# it through. On 12 Oct the bot's start said it could not post there:
# "the bot is missing Attach Files there". Naming it in the bot's own
# overwrite, which Discord applies last, makes the channel give it whatever
# the role or @everyone say, the way the ticket channel's thread bits do.
JOIN_BOT_NEEDS = BOT_NEEDS + ('attach_files',)


# And in every channel the build writes (#3317): it opens that channel's
# Changelog thread, locks it, and posts the changes in it. A read only
# channel's @everyone overwrite denies threads, so these are named.
DOC_BOT_NEEDS = BOT_NEEDS + ('create_public_threads', 'send_messages_in_threads',
                             'manage_threads')


# The channels bot.py opens ticket threads in, by their keys in PLAN.
TICKET_KEYS = ('TICKETS', 'PLAYTEST', 'SEATS', 'JOBS')


def bot_needs(spec):
    key = spec.get('key')
    if spec.get('post'):
        return DOC_BOT_NEEDS
    if key in TICKET_KEYS:
        return TICKET_BOT_NEEDS
    if key == 'JOIN':
        return JOIN_BOT_NEEDS
    return BOT_NEEDS


def with_bot(guild, out, needs=BOT_NEEDS):
    me = getattr(guild, 'me', None)
    if me is not None:
        out[me] = discord.PermissionOverwrite(**dict((n, True) for n in needs))
    return out


def shuts_out(ch, needs=BOT_NEEDS):
    """Whether @everyone's overwrite on this channel takes away one of the
       ones the bot needs there.

       Read off the channel as it stands rather than off its mode in PLAN.
       The gate on the live server was set by hand, and the modes only say
       what a channel this makes gets, so a mode can be wrong about a channel
       that is already there in either direction. Nothing this makes names the
       bot's own role, so without Administrator this deny is what keeps the
       bot out, and where there is none the bot's role already lets it in."""
    ev = getattr(getattr(ch, 'guild', None), 'default_role', None)
    if ev is None:
        return False
    have = ch.overwrites_for(ev)
    return any(getattr(have, n) is False for n in needs)


async def keep_bot(ch, needs=BOT_NEEDS):
    """Give the bot its own overwrite in a channel that is already there.

       overwrites() only reaches a channel when it is made, and every channel
       on the live server was made, or gated by hand, before this existed, so
       without this a re-run would let the bot into nothing. Only a channel
       that shuts @everyone out is touched, and only the bot's own overwrite
       on it. Only the ones it needs are set, anything else already on it
       stays as it is, and a channel that already has all of them is not written
       to at all, so running this again after Administrator is gone changes
       nothing and asks Discord for nothing.

       A channel PLAN names more needs for than the three (the ticket
       channel, the join channel) is touched whether or not @everyone is shut
       out: those bits are the channel's own job, and the bot's role holding
       them server wide is not something a build can see while it still has
       Administrator (#2341)."""
    if ch is None:
        return
    if tuple(needs) == BOT_NEEDS and not shuts_out(ch, needs):
        return
    me = getattr(getattr(ch, 'guild', None), 'me', None)
    if me is None:
        return
    have = ch.overwrites_for(me)
    need = dict((n, True) for n in needs if getattr(have, n) is not True)
    if not need:
        return
    what = '#' + ch.name + ' lets the bot in without Administrator'
    if CHECK:
        say('would change', what)
        return
    have.update(**need)
    try:
        await ch.set_permissions(me, overwrite=have,
                                 reason='Thornswood setup, the bot keeps its '
                                        'channels without Administrator')
        say('bot', what)
    except discord.HTTPException:
        failed.append(what + ' (Discord refused it)')


async def keep_extra(ch, spec, roles):
    """
    Give a channel's extra_roles their overwrite when the channel is already
    there.

    The same reason keep_bot exists: overwrites() only reaches a channel when
    it is made, so a #test-tasks made by hand, or one made by a run from
    before the role existed, would shut out the very people its extra_roles
    name. Only those roles are touched, only the three permissions they need
    are set, anything else already on them stays, and a role that has all
    three is not written to at all, so a second run asks Discord for nothing.
    """
    names = spec.get('extra_roles') or ()
    guild = getattr(ch, 'guild', None)
    if ch is None or not names or guild is None:
        return
    for name in names:
        r = _named(guild, roles, name)
        if r is None:
            continue
        have = ch.overwrites_for(r)
        need = dict((n, True) for n in TALK_NEEDS if getattr(have, n) is not True)
        if not need:
            continue
        what = '#' + ch.name + ' lets ' + name + ' in'
        if CHECK:
            say('would change', what)
            continue
        have.update(**need)
        try:
            await ch.set_permissions(r, overwrite=have,
                                     reason='Thornswood setup, the channel\'s '
                                            'extra roles')
            say('role', what)
        except discord.HTTPException:
            failed.append(what + ' (Discord refused it)')


def _named(guild, roles, name):
    return roles.get(name) or discord.utils.get(guild.roles, name=name)


def _also(guild, roles, out, extra, talk):
    """
    The roles one channel wants on top of what its mode gives everybody.

    A mode is the gate the whole server is built from, so widening one to
    suit a single channel widens every channel that uses it. extra_roles on
    that channel's own line in PLAN is the narrow way to do it: these are
    looked up by name on the server, so a role that is not in ROLES is still
    found, and one that is not there at all is passed over rather than
    guessed at.

    Nothing to add on a public channel, which has no overwrites at all,
    because there is nothing being denied for this to get around.
    """
    for name in (extra or ()):
        r = _named(guild, roles, name)
        if r is not None:
            out[r] = talk
    return out


# The modes whose readers are roles by name, not a hold's, a faction's or
# a staff space's own, which the Member line has no need of.
_PLAIN_MODES = ('membersread', 'open', 'openread', 'chatread', 'pathfind', 'staffbump',
                'testersread')


def _seen_by(role):
    """The channels of PLAN that somebody holding only this role sees, named
       from the modes, so the audit's line about who sees what follows the
       plan instead of saying an old order. None is somebody with no role."""
    names = []
    for _, chans in PLAN:
        for ch in chans:
            mode = ch.get('mode')
            if everyone_reads(mode):
                names.append('#' + ch['name'])
            elif role is not None and mode in _PLAIN_MODES:
                readers, talkers, _ = mode_audience(mode)
                # A channel's own read_extra and extra_roles let one more
                # role in there alone (#general-chat and #travelers-questions
                # for Member).
                readers = tuple(readers) + tuple(ch.get('read_extra') or ())
                talkers = tuple(talkers) + tuple(ch.get('extra_roles') or ())
                if role in readers or role in talkers:
                    names.append('#' + ch['name'])
    return ', '.join(names) or 'nothing'


# Who each mode lets in, by role name: (readers, talkers, posters). A reader
# sees and reads back and cannot post; a talker sees and posts; a poster in a
# read only channel posts and tidies. A name in more than one list ends with
# the last one's overwrite, and Discord lets any allowing role of a person win
# over a denying one, so somebody who is both a reader and a poster posts.
def mode_audience(mode, hold=None, space=None, faction=None):
    tester = ('Playtester',) + STAFF
    if mode == 'read':
        return (), (), COUNCIL_ROLES
    if mode == 'membersread':
        return ('Member',) + tester, (), COUNCIL_ROLES
    if mode in ('open', 'pathfind', 'openread', 'chatread'):
        return (), tester, ()
    if mode == 'staffbump':
        return ('Member', 'Playtester'), STAFF, ()
    if mode == 'testersread':
        return tester, (), COUNCIL_ROLES
    if mode in ('hold', 'holdread', 'holdcourt', 'holdguard'):
        if hold is None:
            return (), HOLD_STAFF, ()
        jarl, court, steward, guard, citizen = hold_roles(hold)
        if mode == 'hold':
            return (), HOLD_STAFF + (jarl, court, steward, guard, citizen), ()
        if mode == 'holdread':
            return ((citizen, guard) + HOLD_STAFF, (),
                    (jarl, steward, court) + COUNCIL_ROLES)
        if mode == 'holdcourt':
            return (), HOLD_STAFF + (jarl, steward, court), ()
        return (), HOLD_STAFF + (jarl, guard), ()
    if mode in ('faction', 'factionread', 'factionlead'):
        if faction is None:
            return (), FACTION_STAFF, ()
        lead, officer, member = faction_roles(faction)
        if mode == 'faction':
            return (), FACTION_STAFF + (member, lead, officer), ()
        if mode == 'factionread':
            return (member,) + FACTION_STAFF, (), (lead, officer) + COUNCIL_ROLES
        return (), FACTION_STAFF + (lead, officer), ()
    if mode == 'staff':
        return (), STAFF, ()
    if mode == 'staffread':
        return STAFF, (), COUNCIL_ROLES
    if mode == 'council':
        return (), COUNCIL_ROLES, ()
    if mode in ('space', 'spaceread', 'spacerules'):
        c = space_of(space)
        if c is None:
            raise ValueError('mode %s needs space= one of %s'
                             % (mode, ', '.join(x[1] for x in STAFF_CATEGORIES)))
        ranks = (c[3],) + c[4] + SPACE_GUESTS.get(c[1], ())
        if mode == 'space':
            return (), ranks + COUNCIL_ROLES, ()
        if mode == 'spaceread':
            return ranks, (), COUNCIL_ROLES
        return ranks + COUNCIL_ROLES, (), OWNERS + (c[3],)
    if mode == 'public':
        return (), (), ()
    raise ValueError('no such mode: %s' % mode)


def overwrites(guild, mode, roles, hold=None, needs=BOT_NEEDS, extra=None,
               space=None, read_extra=None, faction=None, tickets=False):
    """Every overwrite a category or channel of this mode gets: @everyone
       shut out (or read only), each role the mode names, extra_roles talking
       and read_extra reading on that one channel, and the bot. tickets is a
       channel bot.py opens ticket threads in (TICKET_KEYS)."""
    ev = guild.default_role
    deny_all  = discord.PermissionOverwrite(view_channel=False)
    # No command either: a command's answer is a post, and nobody but the
    # council and the bot posts in a read channel (Patrick, 12 Nov: nobody
    # talks in #welcome-travelers).
    read_only = discord.PermissionOverwrite(send_messages=False,
                                            add_reactions=True,
                                            create_public_threads=False,
                                            send_messages_in_threads=False,
                                            use_application_commands=False)
    reader    = discord.PermissionOverwrite(view_channel=True,
                                            read_message_history=True,
                                            send_messages=False,
                                            create_public_threads=False,
                                            send_messages_in_threads=False)
    talk      = discord.PermissionOverwrite(view_channel=True,
                                            send_messages=True,
                                            read_message_history=True)
    poster    = discord.PermissionOverwrite(view_channel=True,
                                            send_messages=True,
                                            read_message_history=True,
                                            manage_messages=True)
    # Public has no overwrites at all, so there is nothing being denied for
    # the bot or anybody else to get around.
    if mode == 'public':
        return {}
    readers, talkers, posters = mode_audience(mode, hold, space, faction)
    readers = tuple(readers) + tuple(read_extra or ())
    if tickets:
        # A ticket is a private thread the bot opens off this channel and adds
        # the person and staff to, and a thread takes its permissions from the
        # channel. The readers' Send Messages in Threads denied left nobody
        # without Administrator able to answer in one: not the person who
        # opened it, not Support or the Moderators (#5935, the audit of
        # 12 Nov 2026 showing the live channels as the plan). The threads are
        # private and not invitable, so a reader writes only in the ones the
        # bot added them to, and opens none of their own.
        reader = discord.PermissionOverwrite(view_channel=True,
                                             read_message_history=True,
                                             send_messages=False,
                                             create_public_threads=False,
                                             create_private_threads=False,
                                             send_messages_in_threads=True)
    if mode == 'staffbump':
        # The readers run no command (a /bump is one); staff talk and get
        # the commands back.
        reader = discord.PermissionOverwrite(view_channel=True,
                                             read_message_history=True,
                                             send_messages=False,
                                             create_public_threads=False,
                                             send_messages_in_threads=False,
                                             use_application_commands=False)
        talk = discord.PermissionOverwrite(view_channel=True,
                                           send_messages=True,
                                           read_message_history=True,
                                           use_application_commands=True)
    if mode == 'openread':
        # @everyone's read only overwrite takes posting, threads and commands
        # away, and a role's overwrite gives back only what it names, so the
        # talkers get every one of them back: in #general-chat a Playtester
        # still answers in a thread and runs a command.
        talk = discord.PermissionOverwrite(view_channel=True,
                                           send_messages=True,
                                           read_message_history=True,
                                           create_public_threads=True,
                                           send_messages_in_threads=True,
                                           use_application_commands=True)
    # In #general-chat a Playtester talks, and only staff start a thread or
    # run a command (Patrick, 26 Nov 2026, page card q-6961-general-chat:
    # "no threads and commands except staff"): @everyone's read only
    # overwrite takes both away and staff get them back.
    staff_talk = discord.PermissionOverwrite(view_channel=True,
                                             send_messages=True,
                                             read_message_history=True,
                                             create_public_threads=True,
                                             send_messages_in_threads=True,
                                             use_application_commands=True)
    out = {ev: read_only if everyone_reads(mode) else deny_all}
    for names, ow in ((readers, reader), (talkers, talk), (posters, poster)):
        for n in names:
            r = _named(guild, roles, n)
            if r is not None:
                out[r] = staff_talk if mode == 'chatread' and ow is talk and n in STAFF else ow
    # Every mode but public shuts @everyone out of something the bot needs,
    # so every one of them names the bot as well.
    return with_bot(guild, _also(guild, roles, out, extra, talk), needs)


def spec_overwrites(guild, spec, roles):
    """overwrites() for one line of PLAN."""
    return overwrites(guild, spec.get('mode', 'open'), roles, spec.get('hold'),
                      bot_needs(spec), spec.get('extra_roles'),
                      spec.get('space'), spec.get('read_extra'), spec.get('faction'),
                      tickets=spec.get('key') in TICKET_KEYS)


def hold_roles(hold):
    """(Jarl, Court, Steward, Guard, Citizen) of a hold, by name."""
    if hold not in HOLDS:
        raise ValueError('a hold mode needs hold= one of %s' % ', '.join(HOLDS))
    return (jarl_role(hold), hold + ' Court', 'Steward of ' + hold,
            'Guard of ' + hold, 'Citizen of ' + hold)


def faction_roles(faction):
    """(Leader, Officer, member) of a faction, by name."""
    if faction not in FACTIONS:
        raise ValueError('a faction mode needs faction= one of %s' % ', '.join(FACTIONS))
    i = FACTIONS.index(faction)
    short = FACTION_MEMBERS[i]
    return FACTION_LEADERS[i], short + ' Officer', short


def category_overwrites(guild, catname, roles):
    """overwrites() for a category of the plan: its mode, its space, and
       for a hold's or a faction's category, its hold or faction."""
    cmode, cspace = category_mode(catname)
    return overwrites(guild, cmode, roles, hold=catname if cmode == 'hold' else None,
                      space=cspace, faction=catname if cmode == 'faction' else None)


def category_mode(catname):
    """The mode a category of the plan is gated by, and its space: a staff
       space's category is its space; any other is CATEGORY_MODE's."""
    if space_of(catname) is not None:
        return 'space', catname
    if catname in HOLDS:
        return 'hold', None
    if catname in FACTIONS:
        return 'faction', None
    return CATEGORY_MODE.get(catname, 'open'), None


def rank(r):
    """How high a role sits, the way Discord sorts them: by position, and
       where two share a position the older one (the lower id) above
       (#3317). Positions need not be unique: Discord made the 16 Officer
       roles of 22 Oct all at position 1 and moved nothing up for them."""
    return (r.position, -r.id)


def role_order(guild, out, new=()):
    """Every role under the bot's own, top first, the way the plan wants the
       list (#3317), or None when it already is.

       The plan's roles go in the plan's order into the places the plan's
       roles hold between them, so a role the plan does not name keeps its
       place among them; one made this run (new) first goes straight under
       the plan role above it. Roles something else manages (Server Booster,
       and Patreon and Jockie Music, which their own bots manage) are in the
       list like the rest: the audit said Patreon sat below Playtester after
       every build while they were left out, and a role left out keeps a
       number that the numbers around it can collide with. The bot's own
       highest role is never in it."""
    me = getattr(guild, 'me', None)
    top = getattr(me, 'top_role', None)
    def below_bot(r):
        return (r is not guild.default_role and r.name != '@everyone'
                and (top is None or (r is not top and rank(r) < rank(top))))
    pool = dict((r.id, r) for r in guild.roles if below_bot(r))
    for r in out.values():
        if below_bot(r):
            pool.setdefault(r.id, r)
    have = sorted(pool.values(), key=rank, reverse=True)
    plan = [out[n] for n, _, _, _ in ROLES if n in out and out[n].id in pool]
    made = [r for r in plan if r.name in new]
    order = [r for r in have if r not in made]
    for r in made:
        i = plan.index(r)
        up = [p for p in plan[:i] if p in order]
        order.insert(order.index(up[-1]) + 1 if up else 0, r)
    ids = set(r.id for r in plan)
    slots = [i for i, r in enumerate(order) if r.id in ids]
    for i, r in zip(slots, plan):
        order[i] = r
    if [r.id for r in order] == [r.id for r in have]:
        return None
    return order


def role_positions(order, room):
    """{role: position} that puts order (top first) in that order using only
       positions 1 to room, or None when it cannot be done (#3317).

       Discord turns down a request that asks for a position at or above the
       bot's own role, and the build of 22 Oct asked for 1 to 123 under a
       bot at 110: the 16 Officer roles were made at position 1 beside
       Updates Pings, so 125 roles sat in 109 numbers. A role may share its
       position with the one under it when it is the older of the two (the
       lower id), since Discord sorts a shared position by id, older above
       (rank). Every role takes a position of its own while there is room
       for the rest above it, so a server with room gets 1 to N, and roles
       share only as many positions as the room makes them."""
    up = list(reversed(order))
    n = len(up)
    share = [False] + [up[i].id < up[i - 1].id for i in range(1, n)]
    need = [0] * (n + 1)
    for i in range(n - 1, -1, -1):
        need[i] = need[i + 1] + (0 if share[i] else 1)
    if need[0] > room:
        return None
    at = {}
    p = 0
    for i, r in enumerate(up):
        if not (share[i] and p + 1 + need[i + 1] > room):
            p += 1
        at[r] = p
    return at


def _manager(r):
    """Who manages a role, in words: a bot, an integration, server boosting,
       or nothing."""
    tags = getattr(r, 'tags', None)
    if tags is None:
        return 'none' if not getattr(r, 'managed', False) else 'managed'
    if getattr(tags, 'bot_id', None):
        return 'bot %s' % tags.bot_id
    if getattr(tags, 'integration_id', None):
        return 'integration %s' % tags.integration_id
    if tags.is_premium_subscriber():
        return 'server boosting'
    if getattr(tags, 'subscription_listing_id', None):
        return 'server subscription %s' % tags.subscription_listing_id
    if tags.is_guild_connection():
        return 'linked role'
    return 'managed' if getattr(r, 'managed', False) else 'none'


def role_numbers(guild):
    """Lines that say every role's position as Discord gives it, who manages
       it, which positions two roles share, and the positions role_order
       would ask for: what the one order request is made of (#3317). Read
       only."""
    me = getattr(guild, 'me', None)
    top = getattr(me, 'top_role', None)
    pos = getattr(top, 'position', None)
    out = ['the bot\'s highest role is %s, at position %s' % (getattr(top, 'name', '?'), pos)]
    roles = sorted(guild.roles, key=rank, reverse=True)
    for r in roles:
        out.append('%4d  %s  (%s%s)' % (r.position, r.name, _manager(r),
                                        ', above the bot' if top is not None and rank(r) > rank(top)
                                        else ''))
    seen = {}
    for r in roles:
        seen.setdefault(r.position, []).append(r.name)
    for p, names in sorted(seen.items(), reverse=True):
        if len(names) > 1:
            out.append('position %d is held by %d roles: %s' % (p, len(names), ', '.join(names)))
    below = [r for r in roles if top is not None and r is not top and rank(r) < rank(top)
             and r is not guild.default_role]
    out.append('%d roles sit under the bot\'s highest role, %d of them another bot\'s, '
               'in the %s positions under it'
               % (len(below), sum(1 for r in below if _bots_role(r)),
                  max(0, pos - 1) if pos is not None else '?'))
    return out


def _bots_role(r):
    """Discord's own role for a bot, this one or another."""
    try:
        return bool(r.is_bot_managed())
    except AttributeError:
        return False


async def keep_role(role, hoist, perms):
    """Give a role that is already there the permissions and the member-list
       group the plan has for it (#3317). Until then a role kept whatever it
       was made with or given by hand, so the plan said one thing and the
       server another. A role Discord, Patreon or the bot makes keeps its
       own permissions and only takes its group from here (#3317: Server
       Booster and Patreon show in their own group), and one already right is
       left alone, so a second run asks for nothing. Discord's own role for
       a bot is never touched."""
    outside = role.name in NOT_MADE
    if getattr(role, 'managed', False) and not outside:
        return
    change = {}
    if not outside and role.permissions.value != perms.value:
        change['permissions'] = perms
    if bool(getattr(role, 'hoist', hoist)) != bool(hoist):
        change['hoist'] = hoist
    if not change:
        return
    what = 'role %s gets the plan\'s %s' % (role.name, ' and '.join(
        'permissions' if k == 'permissions' else 'member-list group' for k in change))
    if CHECK:
        say('would change', what)
        return
    try:
        await role.edit(reason='Thornswood setup, the role as the plan has it', **change)
        say('role', what)
    except discord.HTTPException as e:
        failed.append('%s (%s)' % (what, refused(e)))


async def keep_everyone(guild):
    """Give @everyone what it is missing of PLAIN, server wide, and leave
       the rest of what it holds as it is."""
    ev = guild.default_role
    have = ev.permissions
    _, missing = perm_diff(have, PLAIN)
    if not missing:
        return
    what = '@everyone gets %s server wide' % ', '.join(missing)
    if CHECK:
        say('would change', what)
        return
    try:
        await ev.edit(permissions=discord.Permissions(have.value | PLAIN.value),
                      reason='Thornswood setup, the everyday set @everyone holds')
        say('role', what)
    except discord.HTTPException as e:
        failed.append('%s (%s)' % (what, refused(e)))


# Roles renamed in place (#3317): a plan role that is missing is looked for
# under these names and renamed, so everybody holding it keeps it and the
# server never has two. Lead GM is how the lead gamemaster role was spelled
# by hand once (the Live smoke lock of 1 October named both).
# "Councilor of Raven Rock" was renamed by hand before the plan said it, and
# the bot, which looked for the old name, made an empty "Jarl of Raven Rock"
# beside it on 15 Dec 2026: drop_old_role takes that one off.
ROLE_WAS = {
    'Councilor of Raven Rock': ('Jarl of Raven Rock',),
    'Lead Gamemaster': ('Lead GM',),
    'Free Skyrim Trading Company': ('Trading Company',),
}


async def rename_role(have, name):
    """The role name used to be (ROLE_WAS), renamed to name, or None.
       Under -Check it is only said, and the old role is handed back so the
       rest of the check reads it."""
    for old in ROLE_WAS.get(name, ()):
        role = have.get(old)
        if role is None:
            continue
        what = 'role %s becomes %s' % (old, name)
        if CHECK:
            say('would rename', what)
            return role
        try:
            await role.edit(name=name, reason='Thornswood setup, renamed by the plan')
            say('renamed', what)
        except discord.HTTPException as e:
            failed.append('%s (%s)' % (what, refused(e)))
        return role
    return None


async def drop_old_role(have, name):
    """The server holds name and a name it used to have (ROLE_WAS) as two
       roles: the old one goes, once nobody holds it. While somebody does, it
       stays and the run says so, because deleting it takes their role."""
    for old in ROLE_WAS.get(name, ()):
        role = have.get(old)
        # The one renamed this run is still in have under its old name.
        if role is None or role is have.get(name):
            continue
        what = 'role %s, which is %s now' % (old, name)
        holders = len(getattr(role, 'members', None) or [])
        if holders:
            failed.append('%s was not removed, because it is held by %d. Give them %s and take it off them first'
                          % (what, holders, name))
        elif CHECK:
            say('would remove', what)
        else:
            try:
                await role.delete(reason='Thornswood setup, renamed by the plan')
                say('removed', what)
            except discord.HTTPException as e:
                failed.append('%s was not removed (%s)' % (what, refused(e)))


async def ensure_roles(guild):
    have = {r.name: r for r in guild.roles}
    out = {}
    new = set()
    for name, colour, hoist, perms in ROLES:
        if name not in have and not ONLY:
            old = await rename_role(have, name)
            if old is not None:
                have[name] = old
        if name in have:
            out[name] = have[name]
            kept.append('role ' + name)
            if not ONLY:
                await keep_role(have[name], hoist, perms)
                await drop_old_role(have, name)
            continue
        if ONLY:
            continue
        if name in NOT_MADE:
            say('note', 'there is no ' + name + ' role, and Discord, Patreon '
                'or the bot makes that one, not this')
            continue
        if CHECK:
            say('would make', 'role ' + name)
            continue
        try:
            out[name] = await guild.create_role(
                name=name, colour=discord.Colour(colour), hoist=hoist,
                mentionable=True, permissions=perms,
                reason='Thornswood setup')
            new.add(name)
            made.append('role ' + name)
            say('role', name)
        except discord.Forbidden:
            failed.append('role ' + name + ' (the bot needs to be higher up '
                          'the role list than the roles it makes)')
    if ONLY:
        return out
    await keep_everyone(guild)
    # The whole list in one request, the one Discord's own client sends when a
    # role is dragged (#3317). It was one role.edit(position=) a role, each
    # worked out by discord.py from the cache of before the last, which the
    # gateway had not yet caught up with: the live build of 22 Oct left seven
    # roles out of place. role_order puts a role made this run under the plan
    # role above it as well. role_positions numbers them under the bot's own
    # role: the 22 Oct run asked for 1 to 123 under a bot at 110 and Discord
    # turned the whole request down (400 Missing Permissions).
    order = role_order(guild, out, new)
    if order is not None:
        what = 'the %d roles under the bot into the plan\'s order' % len(order)
        top = getattr(getattr(guild, 'me', None), 'top_role', None)
        room = (top.position - 1) if top is not None else len(order)
        at = role_positions(order, room)
        if at is None:
            failed.append('the roles were not put in order: %d roles sit under the '
                          'bot\'s role and they do not fit in the %d positions under it, '
                          'even sharing them (-Audit lists the numbers)' % (len(order), room))
        elif CHECK:
            say('would move', what)
        else:
            try:
                got = await guild.edit_role_positions(
                    positions=at, reason='Thornswood setup, the order in the plan')
                say('moved', what)
                wrong = order_after(order, got)
                if wrong:
                    failed.append('Discord took the role order but put %s' % wrong)
            except discord.HTTPException as e:
                failed.append('the roles were not put in order (%s)' % refused(e))
    await give_bots_clanker(guild, out.get(CLANKER))
    return out


async def give_bots_clanker(guild, role):
    """Clanker to every bot in the server that has not got it, this one
       included, and to nobody else. It is never taken from anybody."""
    if role is None:
        return
    for m in getattr(guild, 'members', None) or []:
        if not getattr(m, 'bot', False) or role in getattr(m, 'roles', []):
            continue
        what = 'role %s for the bot %s' % (CLANKER, m.name)
        if CHECK:
            say('would give', what)
            continue
        try:
            await m.add_roles(role, reason='Thornswood setup: every bot holds Clanker')
            say('gave', what)
        except discord.HTTPException as e:
            failed.append('%s (%s)' % (what, refused(e)))


def order_after(order, roles):
    """What Discord's answer to the order request has out of place, in words,
       or '' when it has every role of order where order put it. Discord
       answers with every role and its new position; this is what says the
       shared positions sorted the way rank says (#3317)."""
    if not roles:
        return ''
    ids = dict((r.id, i) for i, r in enumerate(order))
    names = dict((r.id, r.name) for r in order)
    live = [r for r in sorted(roles, key=rank, reverse=True) if r.id in ids]
    for a, b in zip(live, live[1:]):
        if ids[a.id] > ids[b.id]:
            return '%s above %s' % (names[a.id], names[b.id])
    return ''


def with_members(live, want):
    """want, plus every overwrite live has for one member who is not the
       bot. Those are somebody's own (a moderator's mute, a person let into
       one channel), set by hand on purpose, and the plan never names people."""
    out = dict(want)
    names = set(id(t) for t in want)
    for t, o in (live or {}).items():
        if id(t) in names or hasattr(t, 'permissions'):
            continue
        guild = getattr(t, 'guild', None)
        if getattr(t, 'id', None) == getattr(getattr(guild, 'me', None), 'id', -2):
            continue
        out[t] = o
    return out


async def keep_overwrites(place, want, what):
    """Set a category's or channel's overwrites to exactly what its mode
       gives (#3317), keeping each member's own. Nothing is asked of Discord
       when they already match."""
    guild = getattr(place, 'guild', None)
    live = getattr(place, 'overwrites', {}) or {}
    full = with_members(live, want)
    if not overwrite_diff(guild, live, full):
        return
    if CHECK:
        say('would change', what + ' gets the overwrites of its mode')
        return
    try:
        await place.edit(overwrites=full,
                         reason='Thornswood setup, the overwrites of its mode')
        say('access', what + ' has the overwrites of its mode')
    except discord.HTTPException as e:
        failed.append('%s kept its old overwrites (%s)' % (what, refused(e)))


async def bring_back(guild, cat, spec, want):
    """A planned channel that is not in its place, found under a name and
       category it had before (spec['was']) and renamed or moved here, so its
       id, history and posts go with it. None when there is none; False under
       -Check, which only says it would."""
    for old_cat, old_name in spec.get('was') or ():
        for ch in guild.channels:
            if isinstance(ch, discord.CategoryChannel):
                continue
            where = getattr(getattr(ch, 'category', None), 'name', None)
            # The old category may have been renamed already this run.
            cats = (old_cat,) + tuple(n for n, olds in CATEGORY_WAS.items()
                                      if old_cat in olds)
            if ch.name == old_name and where in cats:
                what = '#%s in %s becomes #%s in %s' % (old_name, where, want,
                                                        getattr(cat, 'name', 'no category'))
                if CHECK:
                    say('would move', what)
                    return False
                try:
                    await ch.edit(name=want, category=cat,
                                  reason='Thornswood setup, renamed or moved by the plan')
                    say('moved', what)
                    return ch
                except discord.HTTPException as e:
                    failed.append('%s (%s)' % (what, refused(e)))
                    return None
    return None


def plan_spec(key):
    """(category, spec) of the plan channel with that key, or (None, None)."""
    for catname, specs in PLAN:
        for spec in specs:
            if spec.get('key') == key:
                return catname, spec
    return None, None


def plan_channel(guild, key):
    """The live channel the plan names by key, found by its name in its
       category, or None."""
    catname, spec = plan_spec(key)
    if spec is None:
        return None
    want = spec['name'].lower().replace(' ', '-') if spec['kind'] != 'voice' else spec['name']
    for ch in getattr(guild, 'channels', ()):
        cat = getattr(ch, 'category', None)
        if ch.name == want and getattr(cat, 'name', None) == catname:
            return ch
    return None


def _plain(key):
    catname, spec = plan_spec(key)
    return '#' + (spec['name'] if spec is not None else key.lower())


def topic_text(guild, spec):
    """The topic the plan gives a channel, as Discord should hold it (#3317).
       A topic names another channel as <#KEY>, the way content.py does, and
       that becomes a mention of the channel the plan has under that key, so
       it follows the channel through a rename and never points at one that
       is gone: #general-chat's hand-written topic sent bug reports to a
       channel deleted since, which Discord shows as #unknown. A key whose
       channel is not on the server becomes its name in plain words."""
    topic = spec.get('topic')
    if not topic:
        return topic
    def one(m):
        ch = plan_channel(guild, m.group(1)) if guild is not None else None
        return '<#%d>' % ch.id if ch is not None else _plain(m.group(1))
    return re.sub(r'<#([A-Z_]+)>', one, topic)


def topic_words(spec):
    """The plan's topic for a reader of the layout doc: each <#KEY> as the
       channel's name."""
    return re.sub(r'<#([A-Z_]+)>', lambda m: _plain(m.group(1)), spec.get('topic') or '')


def gone_mentions(guild, text):
    """The ids of channels text mentions that are not on the server."""
    have = set(getattr(c, 'id', None) for c in getattr(guild, 'channels', ()))
    have.update(getattr(t, 'id', None) for t in getattr(guild, 'threads', ()) or ())
    return [int(i) for i in re.findall(r'<#(\d+)>', text or '') if int(i) not in have]


async def keep_forum_tags(ch, spec, want):
    """The tags the plan gives a forum, there and open to everyone (#9530).

       #test-findings' tags were set by hand in Discord and nothing in the
       plan named them, so no run could see a tag list that left a tester
       nothing to post with, as in Playtest 14. A forum that requires a tag
       takes a post only with a tag the poster may pick, and a tag marked
       for moderators is one nobody without Manage Threads can pick. The
       plan's tags are added when missing and opened when moderated; every
       other tag, its id and the forum's require setting stay as they are."""
    names = spec.get('tags') or ()
    if not names or not isinstance(ch, getattr(discord, 'ForumChannel', ())):
        return
    have = list(getattr(ch, 'available_tags', None) or [])
    by = dict((str(getattr(t, 'name', '')).casefold(), t) for t in have)
    missing = [n for n in names if n.casefold() not in by]
    shut = [by[n.casefold()] for n in names
            if n.casefold() in by and getattr(by[n.casefold()], 'moderated', False)]
    if not missing and not shut:
        return
    what = []
    if missing:
        what.append('the tag(s) %s added' % ', '.join(missing))
    if shut:
        what.append('the tag(s) %s open to everyone, not moderators only'
                    % ', '.join(t.name for t in shut))
    if len(have) + len(missing) > 20:
        failed.append('#%s has %d tags and needs %s; Discord takes 20, so a '
                      'person makes room in its settings'
                      % (want, len(have), ', '.join(missing)))
        return
    if CHECK:
        say('would change', '#%s gets %s' % (want, ' and '.join(what)))
        return
    tags = []
    for t in have:
        if t in shut:
            opened = discord.ForumTag(name=t.name, emoji=t.emoji, moderated=False)
            opened.id = t.id
            t = opened
        tags.append(t)
    tags += [discord.ForumTag(name=n) for n in missing]
    try:
        await ch.edit(available_tags=tags, reason='Thornswood setup, the plan\'s tags (#9530)')
    except discord.HTTPException as e:
        failed.append('#%s kept its old tags (%s)' % (want, refused(e)))
        return
    say('tags', '#%s: %s' % (want, ' and '.join(what)))


async def rebuild_as_forum(guild, cat, spec, want, ow, old):
    """The forum the plan wants in place of old, a text channel why_kept
       found nothing in, or old itself when Discord refuses the forum (#4492).
       The forum is made before old is deleted, so a refused forum leaves the
       channel standing; a refused delete leaves both, and says so."""
    try:
        forum = await guild.create_forum(
            want, category=cat, topic=topic_text(guild, spec),
            overwrites=ow, reason='Thornswood setup, rebuilding a text channel as a forum')
    except discord.HTTPException as e:
        failed.append('#%s could not be rebuilt as a forum, and the text channel '
                      'stays (%s)' % (want, refused(e)))
        return old
    made.append('#' + want + ' (rebuilt as a forum)')
    try:
        await old.delete(reason='Thornswood setup, rebuilt as a forum')
    except discord.HTTPException as e:
        failed.append('#%s: the forum is made, and the old text channel of that '
                      'name could not be deleted (%s)' % (want, refused(e)))
        return forum
    say('rebuilt', want + ' is a forum now')
    return forum


async def ensure_channel(guild, cat, spec, roles, found):
    name = spec['name']
    kind = spec['kind']
    want = name.lower().replace(' ', '-') if kind != 'voice' else name

    existing = None
    for ch in guild.channels:
        if ch.name == want and getattr(ch, 'category', None) == cat:
            existing = ch
            break
    ow = spec_overwrites(guild, spec, roles)

    if existing is None:
        existing = await bring_back(guild, cat, spec, want)
        if existing is False:
            # -Check: it would be renamed or moved here, and said so.
            return None

    if existing is None and not spec.get('make', True):
        # In the plan so prune leaves the name alone, gone on purpose, and not
        # made again.
        kept.append('#' + want + ' (not there, and not made again)')
        return None
    if existing is None and CHECK:
        say('would make', ('voice ' if kind == 'voice' else '#') + want)
        return None
    if existing is None:
        try:
            if kind == 'voice':
                existing = await guild.create_voice_channel(
                    name, category=cat, overwrites=ow, reason='Thornswood setup')
            elif kind == 'forum':
                try:
                    existing = await guild.create_forum(
                        want, category=cat, topic=topic_text(guild, spec),
                        overwrites=ow, reason='Thornswood setup')
                except Exception:
                    # No Community on this server yet. A text channel does the
                    # same job with less shape to it, and turning Community on
                    # later plus another run makes the forum.
                    existing = await guild.create_text_channel(
                        want, category=cat, topic=topic_text(guild, spec),
                        overwrites=ow, reason='Thornswood setup')
                    say('note', want + ' is a text channel for now, turn on '
                        'Community and run this again for a forum')
            else:
                existing = await guild.create_text_channel(
                    want, category=cat, topic=topic_text(guild, spec),
                    overwrites=ow, reason='Thornswood setup')
            made.append('#' + want)
            say('channel', want)
        except discord.Forbidden:
            failed.append('#' + want + ' (no permission)')
            return None
    else:
        # Made before Community was on, so it came out as a text channel where
        # a forum was wanted. Discord cannot convert one into the other, so the
        # only fix is a new forum and the old channel deleted, which is why this
        # says so loudly rather than quietly leaving it wrong. The delete goes
        # through why_kept, the check -Prune's own deletes go through, and
        # here a message in the channel keeps it too: its name stays in the
        # plan, so whatever is written in it is somebody's (#4492). The forum
        # is made first, so a forum Discord refuses leaves the channel there.
        if kind == 'forum' and not isinstance(existing, getattr(discord, 'ForumChannel', ())):
            if PRUNE and want in KEEP:
                say('note', '#' + want + ' is a text channel where a forum was '
                    'wanted, and it is never deleted. Make the forum by hand '
                    'if it is wanted')
            elif PRUNE and CHECK:
                # -Check asks Discord for nothing; it said nothing of this
                # and deleted the channel until #3317.
                say('would rebuild', '#' + want + ' as a forum, and delete the text '
                    'channel if no message and no open thread is in it')
            elif PRUNE:
                why = await why_kept(existing, await open_threads(guild), messages=True)
                if why:
                    say('left', '#%s is a text channel where a forum was wanted, '
                        'and it stays: %s. Move or close what is in it, then '
                        'run this again' % (want, why))
                else:
                    existing = await rebuild_as_forum(guild, cat, spec, want, ow, existing)
            else:
                say('note', '#' + want + ' is a text channel where a forum was '
                    'wanted. The only fix for that deletes it, so ask first')
        kept.append('#' + want)
        topic = topic_text(guild, spec)
        if topic and (getattr(existing, 'topic', None) or '') != topic:
            if CHECK:
                say('would change', '#%s gets the plan\'s topic' % want)
            else:
                try:
                    await existing.edit(topic=topic)
                except discord.HTTPException as e:
                    failed.append('#%s kept its old topic (%s)' % (want, refused(e)))
        await keep_overwrites(existing, ow, '#' + want)

    if kind == 'announce' and isinstance(existing, discord.TextChannel):
        try:
            if existing.type is not discord.ChannelType.news:
                if CHECK:
                    say('would change', 'a server or channel setting')
                else:
                    await existing.edit(type=discord.ChannelType.news)
        except Exception:
            say('note', want + ' could not become an announcement channel, '
                'which needs Community on')

    if spec.get('tags') and existing is not None:
        await keep_forum_tags(existing, spec, want)

    if spec.get('key'):
        found[spec['key']] = existing
    return existing


# ------------------------------------------------------------ changelogs --
# Every channel the build writes is a doc, and every doc keeps a changelog
# (#3317). The fingerprints are content.py's (doc_print, unrecorded), so a pull
# request's build checks them without discord.py (#3457).

def doc_keys():
    """Every PLAN key whose channel the build writes."""
    return [s['key'] for _, specs in PLAN for s in specs if s.get('post')]


def check_docs():
    """What stops a build: a written channel with no words, or whose words
       have no change line, or a change line or live words that say what a
       public line never says (content.py, NOT_PUBLIC). [] when every doc is
       in order."""
    bad = []
    keys = []
    for key in doc_keys():
        if key not in C.DOCS:
            bad.append('%s is written by the build and content.py DOCS has no words for it' % key)
        else:
            keys.append(key)
    for key, fp in C.unrecorded(keys):
        bad.append('%s: its words have no change line. Add (\'<YYYY-MM-DD>\', '
                   '\'<what changed and why>\', \'%s\') to the end of '
                   'CHANGES[\'%s\'] in content.py' % (key, fp, key))
    for key, where, what, words in C.unpublic(keys):
        bad.append('%s, %s: %s, which a public line never says (#3656): "%s"'
                   % (key, where, what, words))
    return bad


def nice_date(iso):
    import datetime
    d = datetime.date.fromisoformat(iso)
    return '%d %s %d' % (d.day, d.strftime('%b'), d.year)


def change_lines(key):
    """The changelog of a doc as the thread says it, oldest first."""
    return ['**%s**: %s' % (nice_date(d), line) for d, line, _ in C.CHANGES.get(key) or []]


def wrap_doc_prose(text):
    """Let Discord wrap source prose while retaining Markdown block breaks."""
    lines = []
    fence = None
    continue_line = False
    for line in text.split('\n'):
        marker = re.match(r'^ {0,3}(`{3,}|~{3,})(.*)$', line)
        if fence:
            lines.append(line)
            if marker and marker[1][0] == fence[0] and len(marker[1]) >= len(fence) and not marker[2].strip():
                fence = None
            continue
        if marker:
            fence = marker[1]
        list_item = re.match(r'^ {0,3}(?:[-+*]|\d+[.)])\s+', line)
        block = (not line.strip() or marker or list_item
                 or re.match(r'^(?: {4}|\t| {0,3}(?:#{1,6}(?:\s|$)|>|\||-#\s))', line)
                 or re.fullmatch(r'\*\*.+\*\*', line.strip()))
        if continue_line and not block:
            lines[-1] += ' ' + line.lstrip()
        else:
            lines.append(line)
        # Two trailing spaces and a backslash are explicit Markdown breaks.
        continue_line = bool((not block or list_item) and not line.endswith(('  ', '\\')))
    return '\n'.join(lines)


def doc_with_footer(key, thread=None):
    """A doc's words, ending on its newest change and a link to the
       channel's Changelog thread. The link is the way in: the thread's own
       "started a thread" line can be lost, and Discord archives a quiet
       thread out of the channel's list, but a mention always opens it."""
    lines = C.CHANGES.get(key) or []
    text = wrap_doc_prose(C.DOCS[key])
    if lines:
        d, line, _ = lines[-1]
        where = ('in the Changelog thread, ' + thread.mention) if thread is not None else 'in the Changelog thread'
        text = text.rstrip() + '\n\n*Last changed %s: %s Every change is %s.*\n' % (
            nice_date(d), line, where)
    return text


CHANGELOG = 'Changelog'


async def find_changelog(channel):
    """The channel's Changelog thread, open or archived, or None. Raises
       discord.HTTPException when the archive cannot be read."""
    for t in getattr(channel, 'threads', None) or []:
        if t.name == CHANGELOG:
            return t
    async for t in channel.archived_threads(limit=None):
        if t.name == CHANGELOG:
            return t
    return None


async def keep_changelog(channel, key):
    """The channel's Changelog thread, made and locked if missing, holding
       its doc's change lines as content.py has them, once each and in order,
       and handed back for the post to link (None when it could not be had).
       content.py is the record of what changed. A line reworded or taken
       out there is reworded or taken out here as well (#3656: two lines
       went out saying "Patrick confirmed it (#3656)" and, until then, the
       thread kept every line it was ever sent): the bot's lines from the
       first one that differs on are taken down and the rest posted again,
       so the order stays the order of the changes."""
    if channel is None or not hasattr(channel, 'create_thread'):
        return None
    try:
        thread = await find_changelog(channel)
    except discord.HTTPException as e:
        failed.append('#%s: its Changelog thread could not be looked for (%s)' % (channel.name, refused(e)))
        return None
    if thread is None:
        try:
            kind = (discord.ChannelType.news_thread
                    if getattr(channel, 'type', None) is discord.ChannelType.news
                    else discord.ChannelType.public_thread)
            # A week, the longest Discord keeps a quiet thread in the list.
            thread = await channel.create_thread(name=CHANGELOG, type=kind,
                                                 auto_archive_duration=10080,
                                                 reason='Thornswood setup, the changelog')
            await thread.edit(locked=True)
            say('changelog', '#' + channel.name + ' has its Changelog thread')
        except discord.HTTPException as e:
            failed.append('#%s: its Changelog thread could not be made (%s)' % (channel.name, refused(e)))
            return None
    want = change_lines(key)
    try:
        mine = await changelog_lines(thread, client.user.id)
        same = 0
        while same < len(mine) and same < len(want) and mine[same].content == want[same]:
            same += 1
        if same < len(mine) and getattr(thread, 'archived', False):
            # Discord refuses a delete in an archived thread, and a send
            # would only bring it back after the deletes were refused.
            await thread.edit(archived=False)
        for m in mine[same:]:
            await m.delete()
        for line in want[same:]:
            await thread.send(line)
        if same < len(mine):
            say('changelog', '#%s: %d line(s) no longer in content.py taken down, %d posted again'
                % (channel.name, len(mine) - same, len(want) - same))
    except discord.HTTPException as e:
        failed.append('#%s: its changelog was not brought up to date (%s)' % (channel.name, refused(e)))
    return thread


async def changelog_lines(thread, me_id):
    """The bot's change lines in a Changelog thread, oldest first: its own
       plain messages, never a line Discord adds or anybody else's."""
    out = []
    async for m in thread.history(limit=500, oldest_first=True):
        if (getattr(getattr(m, 'author', None), 'id', None) == me_id and
                getattr(m, 'type', None) in (discord.MessageType.default, discord.MessageType.reply)):
            out.append(m)
    return out


async def changelog_drift(channel, key, me_id):
    """How a doc channel's changelog differs from content.py, as lines for
       the audit: [] when its Changelog thread is there, holds every change
       line, and the channel's post links it. Reads only."""
    try:
        thread = await find_changelog(channel)
    except discord.HTTPException as e:
        return ['its Changelog thread could not be looked for (%s)' % refused(e)]
    if thread is None:
        return ['it has no Changelog thread; -Posts makes it']
    out = []
    try:
        have = [m.content for m in await changelog_lines(thread, me_id)]
        want = change_lines(key)
        gone = [l for l in want if l not in have]
        stale = [l for l in have if l not in want]
        if gone:
            out.append('its Changelog thread is missing %d change line(s); -Posts adds them' % len(gone))
        if stale:
            out.append('its Changelog thread has %d line(s) content.py no longer has; '
                       '-Posts takes them down' % len(stale))
        elif not gone and have != want:
            out.append('its Changelog thread has its lines out of order or twice; -Posts puts them right')
        linked = False
        async for m in channel.history(limit=50):
            if doc_post_of_mine(m, me_id) and thread.mention in (m.content or ''):
                linked = True
                break
        discussion = any(s.get('post_prefix') for _, specs in PLAN for s in specs
                         if s['name'] == channel.name)
        if not linked and discussion:
            async for m in channel.pins(limit=None):
                if doc_post_of_mine(m, me_id) and thread.mention in (m.content or ''):
                    linked = True
                    break
        if not linked:
            out.append('its post does not link its Changelog thread; -Posts writes the link')
    except discord.HTTPException as e:
        out.append('its changelog could not be read (%s)' % refused(e))
    return out


# The first line of bot_rules_gate.GATE_TEXT; test-rules-gate.py checks the
# two are the same.
RULES_GATE_FIRST_LINE = '**React here for the Member role**'


def doc_post_of_mine(message, me_id):
    """A message of the bot's that post() writes and so replaces: its words
       and the "pinned a message" line Discord adds for them. Never the
       "started a thread" line of the Changelog thread: until 23 Oct this
       took every message of the bot's, that line with them, so each -Posts
       run after the first took the changelog out of sight (#3336). Since
       the post's last line links the thread, keep_under takes that line
       away itself (26 Nov 2026)."""
    if getattr(getattr(message, 'author', None), 'id', None) != me_id:
        return False
    # The bot's message in #rules that people react to for Member
    # (bot_rules_gate.py, #5841): the reactions on it are the record that
    # they accepted the rules, so it is never deleted with the rules' words.
    if (getattr(message, 'content', '') or '').startswith(RULES_GATE_FIRST_LINE):
        return False
    # A message with buttons is one of the bot's panels (the ping buttons in
    # #welcome, bot_pings.py), which the bot keeps itself. post() never sends
    # buttons, so none of its words are taken for one.
    if getattr(message, 'components', None):
        return False
    kind = getattr(message, 'type', None)
    return kind in (discord.MessageType.default, discord.MessageType.reply,
                    discord.MessageType.pins_add)


# The last line of a post that links its Changelog thread (doc_with_footer).
CHANGELOG_LINK = re.compile(r'in the Changelog thread, <#\d+>\.\*$')


def _oldest_first(messages):
    """Messages in the order they were sent. By id when every one has one;
       otherwise the order found, reversed, since history reads newest first."""
    if messages and all(isinstance(getattr(m, 'id', None), int) for m in messages):
        return sorted(messages, key=lambda m: m.id)
    return list(reversed(messages))


async def kept_out_of_place(channel, last, me_id, linked):
    """What the bot keeps in a doc channel that does not sit under its words,
       as (message, what) pairs, newest first: 'thread line' for the
       "started a thread" line of its Changelog thread when the words link
       the thread (they are the way in, and the line sat on top of every
       post, Patrick, 26 Nov 2026), 'buttons' for a panel of the bot's above
       the last of its words, and 'gate' for the Member reaction message
       above them. Reads only."""
    out = []
    below = True
    async for m in channel.history(limit=50):
        if last is not None and (m is last or getattr(m, 'id', object()) == getattr(last, 'id', None)):
            below = False
            continue
        if getattr(getattr(m, 'author', None), 'id', None) != me_id:
            continue
        kind = getattr(m, 'type', None)
        if kind is discord.MessageType.thread_created and linked and m.content == CHANGELOG:
            out.append((m, 'thread line'))
        elif below or last is None:
            continue
        elif (getattr(m, 'content', '') or '').startswith(RULES_GATE_FIRST_LINE):
            out.append((m, 'gate'))
        elif getattr(m, 'components', None):
            out.append((m, 'buttons'))
    return out


async def kept_drift(channel, me_id):
    """For the audit: what the bot keeps in a doc channel that is not under
       its words (kept_out_of_place), as lines. Reads only."""
    last, linked = None, False
    try:
        async for m in channel.history(limit=50):
            if (doc_post_of_mine(m, me_id)
                    and getattr(m, 'type', None) != discord.MessageType.pins_add):
                if last is None:
                    last = m
                if CHANGELOG_LINK.search((m.content or '').strip()):
                    linked = True
        found = await kept_out_of_place(channel, last, me_id, linked)
    except discord.HTTPException as e:
        return ['what the bot keeps there could not be read (%s)' % refused(e)]
    said = {'thread line': 'its Changelog thread\'s "started a thread" line is '
                           'in the channel; -Posts takes it away, the post links the thread',
            'buttons': 'its buttons sit above its words; -Posts puts them under',
            'gate': 'the Member reaction message sits above its words; the bot\'s '
                    'next start moves it under them, with who reacted'}
    return [said[what] for _, what in found]


async def keep_under(channel, last, linked):
    """Puts what the bot keeps in a doc channel under its words: the
       Changelog thread's line is taken away, since the post's last line
       links the thread, and a panel of buttons above the words is sent again
       under them, the same words and buttons, and the old one taken down.
       The bot answers a button by its id wherever the message is
       (bot_core.py add_view), so the buttons work the moment they are in.
       The Member reaction message is never sent from here: the reactions on
       it are the record of who accepted the rules, and the bot's start
       moves it under the words, carrying who reacted to it
       (bot_rules_gate.py, Patrick's B on q-6891-rules-reaction-move), so
       it is said and left."""
    me_id = getattr(getattr(client, 'user', None), 'id', None)
    if me_id is None:
        return
    try:
        found = await kept_out_of_place(channel, last, me_id, linked)
    except discord.HTTPException as e:
        failed.append('#%s: what the bot keeps there could not be read (%s)'
                      % (channel.name, refused(e)))
        return
    for m, what in reversed(found):
        try:
            if what == 'thread line':
                await m.delete()
                say('took', '#%s: the "started a thread" line, the post links '
                    'its Changelog' % channel.name)
            elif what == 'buttons':
                await channel.send(m.content, view=discord.ui.View.from_message(m, timeout=None))
                await m.delete()
                say('moved', '#%s: its buttons, under the words' % channel.name)
            else:
                say('left alone', '#%s: the Member reaction message sits above the '
                    'words; the bot\'s next start moves it under them, with who '
                    'reacted' % channel.name)
        except discord.NotFound:
            pass  # gone already
        except discord.HTTPException as e:
            failed.append('#%s: its %s could not be put under the words (%s)'
                          % (channel.name, what, refused(e)))


async def post(channel, text, found):
    """Publish a maintained document. In a discussion channel, replace only
       its owned guide posts and preserve the conversation."""
    if channel is None or text is None:
        return
    for token, ch in found.items():
        if ch is not None:
            text = text.replace('<#' + token + '>', ch.mention)
    # Anything left pointing at a channel that does not exist becomes plain
    # words rather than a broken mention.
    import re
    text = re.sub(r'<#([A-Z]+)>', lambda m: '#' + m.group(1).lower(), text)

    # A guide in an open discussion owns only its headed post. Other bot
    # replies, as well as members' messages, remain part of that discussion.
    prefix = next((s.get('post_prefix') for _, specs in PLAN for s in specs
                   if s['name'] == channel.name), None)
    if prefix:
        text = text.strip()
    if prefix and text.split('\n\n', 1)[0] != prefix:
        failed.append('#%s was not rewritten: its discussion guide must start '
                      'with its heading' % channel.name)
        return
    # The Changelog thread is this document's durable identity. A bot reply
    # can quote the heading without being the guide that this run owns.
    def guide_owner(words):
        match = re.fullmatch(r'\*Last changed \d{1,2} [A-Z][a-z]{2} \d{4}: [^\n]+ '
                             r'Every change is in the Changelog thread, (<#\d+>)\.\*',
                             words.rsplit('\n\n', 1)[-1])
        return match[1] if match else None

    owner = guide_owner(text) if prefix else None
    if prefix and not owner:
        failed.append('#%s was not rewritten: its discussion guide needs its '
                      'Changelog thread before it can be identified' % channel.name)
        return

    chunks, cur = [], ''
    if prefix:
        paragraphs = text.split('\n\n')
        footer = paragraphs[-1]
        if not footer.startswith('*Last changed '):
            failed.append('#%s was not rewritten: its discussion guide needs its '
                          'Changelog thread footer in a paragraph of its own' % channel.name)
            return
        # Every part carries the document's heading and Changelog identity,
        # and is pinned. A later update can find all of them after busy chat.
        body = paragraphs[1:-1]
        if not any(p.strip() for p in body):
            failed.append('#%s was not rewritten: its discussion guide is empty' % channel.name)
            return
        single_room = 1900 - len(prefix) - len(footer) - 4
        whole = '\n\n'.join(body)
        parts = 1 if len(whole) <= single_room else 2
        while True:
            label = '*Part %d of %d*' % (parts, parts)
            room = single_room if parts == 1 else single_room - len(label) - 2
            groups, current = [], []
            for para in body:
                if len(para) > room:
                    failed.append('#%s was not rewritten: each guide paragraph must '
                                  'fit in one message' % channel.name)
                    return
                if current and len('\n\n'.join(current + [para])) > room:
                    groups.append('\n\n'.join(current))
                    current = []
                current.append(para)
            if current:
                groups.append('\n\n'.join(current))
            if len(str(len(groups))) == len(str(parts)):
                break
            parts = len(groups)
        for i, group in enumerate(groups, 1):
            part = '*Part %d of %d*\n\n' % (i, len(groups)) if len(groups) > 1 else ''
            chunks.append(prefix + '\n\n' + part + group + '\n\n' + footer)
    else:
        for para in text.split('\n\n'):
            if len(cur) + len(para) + 2 > 1900:
                chunks.append(cur.strip())
                cur = ''
            cur += para + '\n\n'
        if cur.strip():
            chunks.append(cur.strip())
    def managed(m):
        return (doc_post_of_mine(m, client.user.id)
                and (not prefix or (m.content.split('\n', 1)[0] == prefix
                     and guide_owner(m.content) == owner)))

    # The old posts are found first. A channel whose old posts cannot be
    # read is left as it is and named under "did not manage" (#2736):
    # writing beside them is how a channel came to say its rules twice.
    try:
        old_posts = [m async for m in channel.history(limit=50) if managed(m)]
        if prefix:
            # Discussion can push the guide out of the recent messages.
            # Its pin remains the stable way to find and replace that copy.
            async for m in channel.pins(limit=None):
                if (managed(m)
                        and all(old.id != m.id for old in old_posts)):
                    old_posts.append(m)
    except discord.HTTPException as e:
        failed.append('#%s was not rewritten: its old posts could not be read (%s)'
                      % (channel.name, refused(e)))
        return

    # Its words are edited where they stand, and a post whose words are
    # already these is asked nothing (Patrick, 26 Nov 2026, after a -Posts
    # run: "we dont need to rebuild the discord every fucking time we do a
    # discord change", then "post rewrites"). Until then every run deleted
    # each post and sent it again, changed or not, so all 15 channels showed
    # new messages for 4 changed posts, and each post went under what the
    # bot keeps in its channel: the Changelog thread's line, the Member
    # reaction message in #rules and the ping buttons in #welcome, which
    # belong under the words. An edit keeps a post where it is and tells
    # nobody. Only a post that needs more messages than it has sends any.
    words = _oldest_first([m for m in old_posts
                           if getattr(m, 'type', None) != discord.MessageType.pins_add])
    # The messages it needs beyond those it has are sent first, before any
    # word changes, so a send Discord refuses leaves the old words whole
    # and the run goes on to the next channel (#4493); what did go is taken
    # back, since it would say the words twice (#2736).
    sent = []
    doing = ''
    try:
        for i, c in enumerate(chunks[len(words):], len(words) + 1):
            doing = 'post %d of %d could not be sent' % (i, len(chunks))
            sent.append(await channel.send(c))
    except discord.HTTPException as e:
        failed.append('#%s was not rewritten: %s (%s); its old words stay'
                      % (channel.name, doing, refused(e)))
        for m in sent:
            try:
                await m.delete()
            except discord.NotFound:
                pass  # gone already, which is what this wanted
            except discord.HTTPException as e2:
                failed.append('#%s: message %s it sent could not be taken back (%s); '
                              'its old words stay; remove it before publishing again'
                              % (channel.name, m.id, refused(e2)))
        return
    changed = bool(sent)
    try:
        for i, (m, c) in enumerate(zip(words, chunks), 1):
            if (m.content or '') != c:
                doing = 'post %d of %d could not be edited' % (i, len(chunks))
                await m.edit(content=c)
                changed = True
        for m in words[len(chunks):]:
            doing = 'a post it no longer needs could not be taken down'
            try:
                await m.delete()
            except discord.NotFound:
                pass  # gone already, which is what this wanted
            changed = True
        words = words[:len(chunks)] + sent
        # The first post is pinned, and every part of a discussion guide.
        for i, m in enumerate(words if prefix else words[:1], 1):
            if not getattr(m, 'pinned', False):
                doing = 'post %d of %d could not be pinned' % (i, len(words))
                await m.pin()
    except discord.HTTPException as e:
        failed.append('#%s: %s (%s); its posts are part old, part new until the '
                      'next -Posts' % (channel.name, doing, refused(e)))
        return
    await keep_under(channel, words[-1] if words else None,
                     CHANGELOG_LINK.search(text.strip()) is not None)
    say('wrote' if changed else 'same', '#' + channel.name)


async def write_posts(posts, found):
    """The read only posts of this run's channels, (channel, key) pairs: each
       rewritten with its Changelog thread under -Posts, said under -Check,
       and left alone without -Posts. A whole run and an ONLY run both come
       through here, so they write a post the same way (#3656)."""
    # A draft waits for its lead and Patrick (#3317) and is never written.
    drafts = [(ch, k) for ch, k in posts if k in C.DRAFTS]
    posts = [(ch, k) for ch, k in posts if k not in C.DRAFTS]
    for ch, k in drafts:
        say('left alone', '#%s: its words are a draft waiting on approval'
            % getattr(ch, 'name', k.lower()))
    if CHECK and POSTS:
        for ch, key in posts:
            if ch is not None:
                say('would write', '#' + ch.name + ' and its changelog')
    elif CHECK and posts:
        # What the same run without -Check does: it leaves them alone.
        # This said would write for all seven whether or not -Posts was
        # given (#2519, 22 Oct).
        say('left alone', '%d read only post(s). -Posts rewrites them.' % len(posts))
    elif POSTS:
        for ch, key in posts:
            # The thread first, so the post can link it.
            thread = await keep_changelog(ch, key)
            await post(ch, doc_with_footer(key, thread), found)
    elif posts:
        say('left alone', '%d read only post(s). -Posts rewrites them.' % len(posts))


def law_index_text(title, tags, threads, skip=None):
    """The index post of a forum (#7535), as the messages it is sent in:
       every post but skip, under each of its tags, the tags in the forum's
       own order, and the posts with no tag last. Each post is a channel
       mention, so Discord shows its current title and links it.
       tags: the forum's tag names, in order. threads: (id, [tag name])."""
    groups = [(t, []) for t in tags] + [(None, [])]
    where = dict((t, g) for t, g in groups)
    for tid, names in sorted(threads, key=lambda x: x[0]):
        if tid == skip:
            continue
        mine = [n for n in names if n in where and n is not None]
        for n in mine or [None]:
            where[n].append(tid)
    lines = ['# ' + title, '',
             'Every post in this forum, under each of its tags.']
    for name, ids in groups:
        if not ids:
            continue
        lines += ['', '**%s**' % (name if name is not None else 'No tag yet')]
        lines += ['- <#%d>' % i for i in ids]
    if len(lines) == 3:
        lines += ['', 'Nothing is written here yet.']
    out, cur = [], ''
    for ln in lines:
        add = ln if not cur else cur + '\n' + ln
        if len(add) > 2000:
            out.append(cur)
            cur = ln
        else:
            cur = add
    out.append(cur)
    return out


def _pinned(thread):
    """Whether a forum post is pinned to the top of its forum."""
    return bool(getattr(getattr(thread, 'flags', None), 'pinned', False))


class _IndexConflict(Exception):
    """Discord did not identify a single safe pin change."""


async def _index_state(forum, title, me_id):
    """Read the forum from Discord. The gateway cache can miss the bot's
       own post or keep an old pin. A post can appear on both lists."""
    if forum.type != discord.ChannelType.forum:
        raise _IndexConflict('this channel is not a forum')
    category = getattr(forum.category, 'name', None)
    if any(ch.id != forum.id and ch.name == forum.name
           and getattr(ch.category, 'name', None) == category for ch in forum.guild.channels):
        raise _IndexConflict('another channel has the same name in this category')
    threads = {t.id: t async for t in forum.archived_threads(limit=None) if t.parent_id == forum.id}
    for t in await open_threads(forum.guild, forum_id=forum.id):
        threads[t.id] = t
    mine = [t for t in threads.values() if t.owner_id == me_id and t.name == title]
    if len(mine) > 1:
        raise _IndexConflict('the bot has %d index posts called "%s"' % (len(mine), title))
    pins = [t for t in threads.values() if _pinned(t)]
    if len(pins) > 1:
        raise _IndexConflict('Discord listed %d pinned posts in this forum' % len(pins))
    return threads.values(), (mine[0] if mine else None), (pins[0] if pins else None)


async def index_drift(forum, title, me_id):
    """For the audit: what is wrong with a forum's index post and its pin
       (#7535). Reads only."""
    try:
        _, mine, pinned = await _index_state(forum, title, me_id)
    except _IndexConflict as e:
        return [str(e)]
    except (discord.HTTPException, discord.InvalidData, OSError) as e:
        return ['its posts could not be listed (%s)' % refused(e)]
    out = []
    if mine is None:
        out.append('it has no index post "%s"; a build makes it' % title)
    else:
        if getattr(mine, 'archived', False):
            out.append('its index post is archived')
        if pinned is not mine:
            out.append('its index post is not pinned; a build pins it')
    if pinned is not None and pinned is not mine:
        out.append('"%s" is pinned; the plan pins the index post' % pinned.name)
    return out


async def write_index(forum, title, write=None):
    """The forum's index post (#7535): found by its title among the bot's
       own posts, made when missing, its messages rewritten to
       law_index_text and the post pinned to the top. A forum holds one
       pinned post, so any other post's pin comes off first, and that post
       is otherwise left as it is. write is whether this
       run writes it: a run of the plan's changes always does (#9736), and
       a whole run or a run of named channels only under -Posts, like their
       read only posts (write None). Under -Check a run that would write it
       reads the forum and says whether it would change, and changes
       nothing.

       Until #9736 every run wrote it only under -Posts. Apply-Discord.ps1
       takes -Posts only with -Whole, and the gate never runs -Whole, so
       no run the gate starts could make or keep the index. The index is
       the forum's live posts, which no record holds, so a run cannot
       tell it changed without reading it; it edits only the messages
       that differ, so a run where nothing changed asks Discord nothing
       but the list."""
    if forum is None:
        return
    if write is None:
        write = POSTS
    if not write:
        say('left alone', '#%s: its index post. -Posts rewrites it.' % forum.name)
        return
    me = forum.guild.me.id
    doing = 'its posts could not be listed'
    after = 'the index is as it was until the next run that writes it'
    try:
        threads, mine, pinned = await _index_state(forum, title, me)
        tags = [t.name for t in (getattr(forum, 'available_tags', None) or [])]
        chunks = law_index_text(
            title, tags,
            [(t.id, [x.name for x in (t.applied_tags or [])]) for t in threads],
            skip=mine.id if mine is not None else None)
        if CHECK:
            if mine is None:
                differs = True
            else:
                doing = 'the index post could not be read'
                words = [m async for m in mine.history(limit=None, oldest_first=True)
                         if m.author.id == me]
                differs = ([(w.content or '') for w in words] != chunks
                           or getattr(mine, 'archived', False)
                           or not _pinned(mine))
            say('would write' if differs else 'same', '#%s: its index post' % forum.name)
            if pinned is not None and pinned is not mine:
                say('would unpin', '#%s: "%s", which is kept' % (forum.name, pinned.name))
            if mine is None or not _pinned(mine):
                say('would pin', '#%s: its index post' % forum.name)
            else:
                say('already pinned', '#%s: its index post' % forum.name)
            return
        changed = False
        if mine is None:
            doing = 'the index post could not be made'
            made = await forum.create_thread(name=title, content=chunks[0],
                                             reason='Thornswood setup')
            mine, words = made.thread, [made.message]
            changed = True
        else:
            doing = 'the index post could not be read'
            if getattr(mine, 'archived', False):
                await mine.edit(archived=False)
                changed = True
            words = [m async for m in mine.history(limit=None, oldest_first=True)
                     if m.author.id == me]
        for i, c in enumerate(chunks):
            if i < len(words):
                if (words[i].content or '') != c:
                    doing = 'part %d of the index could not be edited' % (i + 1)
                    await words[i].edit(content=c)
                    changed = True
            else:
                doing = 'part %d of the index could not be sent' % (i + 1)
                await mine.send(c)
                changed = True
        for m in words[len(chunks):]:
            doing = 'a part of the index it no longer needs could not be taken down'
            try:
                await m.delete()
            except discord.NotFound:
                pass  # gone already, which is what this wanted
            changed = True
        if not _pinned(mine):
            after = 'the index is written but not pinned'
            if pinned is not None:
                doing = 'the pin could not be taken off "%s"' % pinned.name
                await pinned.edit(pinned=False)
                # Said at once, so the output has it whatever comes next.
                say('unpinned', '#%s: "%s", which is kept' % (forum.name, pinned.name))
                after = ('the pin is already off "%s", so nothing is pinned there until '
                         'a run pins the index' % pinned.name)
            doing = 'the index post could not be pinned'
            await mine.edit(pinned=True)
            changed = True
        if changed:
            doing = 'the index pin could not be checked'
            after = 'the pin has not been confirmed'
            _, current, holder = await _index_state(forum, title, me)
            if (current is None or current.id != mine.id or current is not holder
                    or getattr(current, 'archived', False)):
                raise _IndexConflict('Discord did not confirm the pin on the active index post')
            say('pinned', '#%s: its index post' % forum.name)
    except _IndexConflict as e:
        failed.append('#%s: %s' % (forum.name, e))
        return
    except (discord.HTTPException, discord.InvalidData, OSError) as e:
        failed.append('#%s: %s (%s); %s' % (forum.name, doing, refused(e), after))
        return
    say('wrote' if changed else 'same', '#%s: its index post' % forum.name)


def planned_indexes(guild):
    """[(forum, index title)] for every forum the plan gives an index that
       is on the server, found by its name in its own category."""
    out = []
    for catname, specs in PLAN:
        for spec in specs:
            if not spec.get('index'):
                continue
            ch = next((c for c in guild.channels if c.name == spec['name']
                       and getattr(getattr(c, 'category', None), 'name', None) == catname),
                      None)
            if ch is None:
                say('left', '#%s has no forum on the server for its index' % spec['name'])
            else:
                out.append((ch, spec['index']))
    return out


def look_up(guild, found):
    """Under ONLY, the channels of PLAN the run did not reach, found by name
       in their own category and put in found, so a named channel's post
       links the live channels it mentions instead of saying their names
       as plain words. Asks Discord for nothing and changes nothing: a
       channel that is not there stays out of found."""
    def want(spec):
        return spec['name'] if spec['kind'] == 'voice' else spec['name'].lower().replace(' ', '-')
    for catname, specs in PLAN:
        cat = None
        if catname:
            cat = discord.utils.get(guild.categories, name=catname)
            if cat is None:
                continue
        for spec in specs:
            key = spec.get('key')
            if not key or found.get(key) is not None:
                continue
            for ch in guild.channels:
                if ch.name == want(spec) and getattr(ch, 'category', None) == cat:
                    found[key] = ch
                    break


def _flags_differ(guild, flags):
    """True when the server's system-channel flags are not the ones wanted.

    A flag this discord.py does not know is left out, so the older library
    is compared on the flags it has.
    """
    cur = getattr(guild, 'system_channel_flags', None)
    if cur is None:
        return True
    for name in ('join_notifications', 'join_notification_replies',
                 'premium_subscriptions', 'guild_reminder_notifications'):
        if not hasattr(flags, name):
            continue
        if getattr(cur, name, None) != getattr(flags, name):
            return True
    return False


async def apply_welcome_and_afk(guild, found):
    """Discord's plain join line, and where it moves people who go quiet.

    The plain "Welcome X" line is a server setting, not a post, and it turns
    #welcome into a list of names. The bot draws a card instead, so this
    switches the plain one off and leaves boosts and the setup tips alone.
    The system channel is set only when the server has none yet: it was set
    by hand to #welcome-travelers, and a re-run must not move it back.

    Discord moves people into AFK itself after five minutes of silence.

    Under -Check this says would change only when the server is not already
    that way, and it never says set.
    """
    try:
        wel = found.get('WELCOME')
        flags = discord.SystemChannelFlags(
            join_notifications=False,
            join_notification_replies=False,
            premium_subscriptions=True,
            guild_reminder_notifications=False)
        # Only when the server has none yet. It was set by hand to
        # #welcome-travelers, where the join cards go, and a re-run moving
        # it back to #welcome would undo that.
        if wel is not None and guild.system_channel is None:
            if CHECK:
                say('would change', 'a server or channel setting')
            else:
                await guild.edit(system_channel=wel, system_channel_flags=flags)
        elif _flags_differ(guild, flags):
            if CHECK:
                say('would change', 'a server or channel setting')
            else:
                await guild.edit(system_channel_flags=flags)
        if not CHECK:
            say('set', "Discord's own join message is off, the bot's card replaces it")
    except TypeError:
        # Older discord.py has no join_notification_replies.
        try:
            flags = discord.SystemChannelFlags(
                join_notifications=False,
                premium_subscriptions=True,
                guild_reminder_notifications=False)
            if _flags_differ(guild, flags):
                if CHECK:
                    say('would change', 'a server or channel setting')
                else:
                    await guild.edit(system_channel_flags=flags)
                    say('set', "Discord's own join message is off")
            elif not CHECK:
                await guild.edit(system_channel_flags=flags)
                say('set', "Discord's own join message is off")
        except Exception:
            say('note', 'could not switch off the plain join message')
    except Exception:
        say('note', 'could not switch off the plain join message')

    try:
        afk = found.get('AFK')
        if afk is not None and guild.afk_channel != afk:
            if CHECK:
                say('would change', 'a server or channel setting')
            else:
                await guild.edit(afk_channel=afk, afk_timeout=300)
                say('set', 'AFK after five minutes goes to ' + afk.name)
    except Exception:
        say('note', 'could not set the AFK channel')


# Discord's own notices about the server (#2955): Community Updates and Safety
# Notifications, the second about raids, DM spam and moderation, some of it
# about named people. Both go to #staff-updates, where staff notices go
# (Patrick, 20 Oct), and never to #staff-general, which is for talk. By the id
# in staff-channel.txt, the one bot.py speaks in, not by name: a name can be
# two channels. They were a hand step on the Enable Community screen, written
# up in the README as #staff-general, until this set them from the plan.
STAFF_CHANNEL_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                  'staff-channel.txt')


async def apply_notice_channels(guild):
    """Points Discord's Community Updates and Safety Notifications channels at
    #staff-updates.

    Neither field exists until Community is on, and the closing lines of a
    run already say to turn it on and run again, so a server without it is
    left alone. Under -Check this says would change only when either one
    points somewhere else, and it never says set. What it cannot do goes
    under "did not manage" with the reason.
    """
    if 'COMMUNITY' not in set(getattr(guild, 'features', []) or []):
        return
    what = "Discord's own community and safety notices"
    try:
        with open(STAFF_CHANNEL_FILE, encoding='utf-8') as f:
            want_id = int(f.read().strip())
    except (OSError, ValueError) as e:
        failed.append('%s: staff-channel.txt gives no channel id (%s)' % (what, e))
        return
    want = guild.get_channel(want_id)
    if want is None:
        failed.append('%s: this server has no channel %d, the id in '
                      'staff-channel.txt' % (what, want_id))
        return
    have = (getattr(guild.public_updates_channel, 'id', None),
            getattr(guild.safety_alerts_channel, 'id', None))
    if have == (want_id, want_id):
        say('left alone', '%s already go to #%s' % (what, want.name))
        return
    if CHECK:
        say('would change', '%s to #%s' % (what, want.name))
        return
    try:
        await guild.edit(public_updates_channel=want, safety_alerts_channel=want,
                         reason='Thornswood setup')
    except discord.HTTPException as e:
        failed.append('%s: could not move them to #%s (%s)' % (what, want.name, refused(e)))
        return
    say('set', '%s go to #%s' % (what, want.name))


def plan_for(only):
    """PLAN, or the part of it ONLY names (#2519): a named category with
       all its channels, and a named channel in its own category. A name
       PLAN does not have is a ValueError naming it."""
    if not only:
        return PLAN
    def key(spec):
        return spec['name'] if spec['kind'] == 'voice' else spec['name'].lower().replace(' ', '-')
    cats = set(c for c, _ in PLAN if c)
    chans = set(key(s) for _, specs in PLAN for s in specs)
    unknown = [n for n in only if n not in cats and n not in chans]
    if unknown:
        raise ValueError('not in the plan: ' + ', '.join(unknown) +
                         '. ONLY takes category names and channel names from PLAN')
    out = []
    for catname, specs in PLAN:
        if catname and catname in only:
            out.append((catname, specs))
            continue
        picked = [s for s in specs if key(s) in only]
        if picked:
            out.append((catname, picked))
    return out


# discord.py hands View Channel back under its old name, read_messages. The
# audit says it the way Discord's own permissions page and this file do.
SAID = {'read_messages': 'view_channel'}


def perm_names(p):
    """The permissions a Permissions holds, by discord.py's names, sorted."""
    return sorted(SAID.get(n, n) for n, v in p if v)


def _ow_dict(o):
    """A PermissionOverwrite as {name: True or False}, the unset left out."""
    return dict((SAID.get(n, n), v) for n, v in o if v is not None)


def perm_diff(have, want):
    """(extra, missing): what have holds that want does not, and the other
       way round, by name."""
    h, w = set(perm_names(have)), set(perm_names(want))
    return sorted(h - w), sorted(w - h)


def target_name(guild, t):
    """Who an overwrite is for, in words: a role's name, the bot, or a
       member by id. A member is never named, so the audit's channel lines
       say nothing about people."""
    if getattr(t, 'id', None) == getattr(getattr(guild, 'me', None), 'id', -1):
        return 'the bot'
    if hasattr(t, 'permissions'):
        return t.name
    return 'member %s' % getattr(t, 'id', '?')


def overwrite_diff(guild, live, want):
    """What differs between two {target: PermissionOverwrite} maps, as one
       line per target that differs, by the target's name. A target only in
       live is said with everything it sets; one only in want is said as
       missing."""
    a = dict((target_name(guild, t), o) for t, o in (live or {}).items())
    b = dict((target_name(guild, t), o) for t, o in (want or {}).items())
    out = []
    for name in sorted(set(a) | set(b)):
        la = _ow_dict(a[name]) if name in a else {}
        wb = _ow_dict(b[name]) if name in b else {}
        if name not in a:
            out.append('%s: no overwrite, the plan gives %s'
                       % (name, _ow_words(wb)))
            continue
        if name not in b:
            out.append('%s: not in the plan, has %s' % (name, _ow_words(la)))
            continue
        diff = []
        for perm in sorted(set(la) | set(wb)):
            if la.get(perm) != wb.get(perm):
                diff.append('%s is %s, plan %s' % (perm, _tri(la.get(perm)),
                                                    _tri(wb.get(perm))))
        if diff:
            out.append('%s: %s' % (name, '; '.join(diff)))
    return out


def _tri(v):
    return 'allowed' if v is True else 'denied' if v is False else 'unset'


def _ow_words(d):
    allow = sorted(k for k, v in d.items() if v is True)
    deny = sorted(k for k, v in d.items() if v is False)
    parts = []
    if allow:
        parts.append('allow ' + ', '.join(allow))
    if deny:
        parts.append('deny ' + ', '.join(deny))
    return '; '.join(parts) or 'nothing'


def doubles(members, ranks=None):
    """[(member, category, [rank, ...])] for everybody holding two or more
       ranks of one staff category (STAFF_RANKS)."""
    out = []
    for m in members:
        mine = set(r.name for r in getattr(m, 'roles', ()) or ())
        for cat, names in (ranks or STAFF_RANKS):
            held = [n for n in names if n in mine]
            if len(held) > 1:
                out.append((m, cat, held))
    return out


def seat_clashes(members):
    """[(member, [staff role, ...], [seat, ...])] for everybody on staff who
       also holds a Jarl or faction leader seat (#3317, Patrick, 22 Oct: no
       staff role may also be a faction leader, and Jarls are faction
       leaders)."""
    out = []
    for m in members:
        mine = [r.name for r in getattr(m, 'roles', ()) or ()]
        staff = [n for n in mine if n in STAFF]
        seats = [n for n in mine if n in SEATS]
        if staff and seats:
            out.append((m, staff, seats))
    return out


def order_slips(roles_by_name):
    """[(higher, lower)] for each pair of neighbouring plan roles the live
       list has the wrong way round: higher is above lower in the plan and
       below it on the server. Roles something else manages are counted too,
       since the run moves those too (role_order) and only this says
       where they are."""
    present = [roles_by_name[n] for n, _, _, _ in ROLES if n in roles_by_name]
    return [(a.name, b.name) for a, b in zip(present, present[1:])
            if rank(a) < rank(b)]


def _who(m):
    return getattr(m, 'display_name', None) or getattr(m, 'name', None) or str(getattr(m, 'id', '?'))


def _names_of(m):
    return [n for n in (getattr(m, 'name', None), getattr(m, 'global_name', None),
                        getattr(m, 'nick', None), getattr(m, 'display_name', None)) if n]


def find_member(members, who):
    """Everybody who is exactly who: their id, or their user name, display
       name or server nickname in any case. Never a part of a name."""
    w = (who or '').strip().lower()
    if not w:
        return []
    if w.isdigit():
        return [m for m in members if getattr(m, 'id', None) == int(w)]
    return [m for m in members if any(n.lower() == w for n in _names_of(m))]


def near_members(members, who):
    """Who has who somewhere in a name, for a give that matched nobody."""
    w = (who or '').strip().lower()
    return [m for m in members if w and any(w in n.lower() for n in _names_of(m))]


def give_refusal(member, rank):
    """Why rank is not given to member, or None. 'already' when they hold it."""
    held = set(r.name for r in getattr(member, 'roles', ()) or ())
    if rank in held:
        return 'already'
    for cat, names in STAFF_RANKS:
        if rank in names:
            other = [n for n in names if n in held]
            if other:
                return ('%s holds %s, a rank of %s, and nobody holds two ranks of '
                        'one category; take that off first'
                        % (_who(member), other[0], cat))
    seats = sorted(n for n in held if n in SEATS)
    if seats:
        return '%s holds %s, and staff hold no seat' % (_who(member), ', '.join(seats))
    return None


async def give(guild):
    """GIVE, and nothing else. See GIVE at the top."""
    have = dict((r.name, r) for r in guild.roles)
    print('\n  Giving staff ranks in %s\n' % guild.name, flush=True)
    for rank, who in GIVE:
        if rank not in STAFF:
            failed.append('%s is not a staff rank of the plan; -Give gives only %s'
                          % (rank, ', '.join(STAFF)))
            continue
        role = have.get(rank)
        if role is None:
            failed.append('there is no %s role on the server yet; a build makes it' % rank)
            continue
        found = find_member(guild.members, who)
        if len(found) != 1:
            near = found or near_members(guild.members, who)
            failed.append('%s matches %s, so %s was not given%s'
                          % (who or 'nobody named', 'nobody' if not found else
                             '%d members' % len(found), rank,
                             ('; names like it: ' + ', '.join(
                                 '%s (%s)' % (_who(m), m.id) for m in near[:10]))
                             if near else ''))
            continue
        m = found[0]
        why = give_refusal(m, rank)
        if why == 'already':
            say('already', '%s holds %s' % (_who(m), rank))
            continue
        if why:
            failed.append('%s was not given: %s' % (rank, why))
            continue
        if CHECK:
            say('would give', '%s to %s' % (rank, _who(m)))
            continue
        try:
            await m.add_roles(role, reason='Thornswood setup, -Give (#3317)')
            say('gave', '%s to %s' % (rank, _who(m)))
        except discord.HTTPException as e:
            failed.append('could not give %s to %s (%s)' % (rank, _who(m), refused(e)))
    if failed:
        print('\n  did not manage:')
        for f in failed:
            print('    ' + f)
    print('')
    return len(failed)


def picture_bytes(name):
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), name), 'rb') as f:
        return f.read()


async def put_pictures(guild, me):
    """The three pictures of the server and the bot's own (PICTURES)."""
    for what, name, field, feature in GUILD_PICTURES:
        up = getattr(guild, field, None)
        say('up now', '%s: %s' % (what, up.url if up else 'none'))
        if feature and feature not in guild.features:
            say('note', 'the server has no %s now: it needs more boosts' % what)
            continue
        if CHECK:
            say('would', 'put %s up as the %s' % (name, what))
            continue
        try:
            await guild.edit(reason='Thornswood pictures', **{field: picture_bytes(name)})
            say('put up', what)
        except (discord.HTTPException, ValueError) as e:
            failed.append('could not put up the %s (%s)' % (what, refused(e)))
    say('up now', "the bot's picture: %s" % me.display_avatar.url)
    if CHECK:
        say('would', "put %s up as the bot's picture" % BOT_PICTURE)
        return
    try:
        await me.edit(avatar=picture_bytes(BOT_PICTURE))
        say('put up', "the bot's picture")
    except (discord.HTTPException, ValueError) as e:
        failed.append("could not put up the bot's picture (%s)" % refused(e))


# DISCORD'S ONBOARDING STAYS OFF (#3317). Patrick picked the bot giving
# Member over Discord's onboarding (q-3317-member-gate, A), and since 12 Nov
# 2026 it is for a reaction to the rules in #rules, which says 18 or over and
# the rules accepted (q-discord-readback, A; bot_rules_gate.py). With
# onboarding on, Discord refuses to shut @everyone out of the last channels it
# can post in, and the live build of 22 Oct left #tickets-and-applications and
# #updates open with "400 Onboarding requires at least one channel where
# @everyone can read and send messages". So a whole build switches it off
# before it gates a channel, and the audit says when it is on.
# Build-Onboarding.py refuses to switch it back on under the gate by its own
# check of the channels @everyone can post in.
ONBOARDING_WHY = ('the bot gives Member for a reaction to the rules in #rules '
                  '(q-discord-readback, A), and while it is on Discord refuses '
                  'to shut @everyone out of its last channels')


async def onboarding_on(guild):
    """True or False, or the reason it could not be read."""
    try:
        ob = await guild.onboarding()
    except discord.HTTPException as e:
        return refused(e)
    return bool(getattr(ob, 'enabled', False))


async def keep_onboarding_off(guild):
    on = await onboarding_on(guild)
    if on is False:
        return
    if on is not True:
        failed.append("could not read Discord's Onboarding (%s)" % on)
        return
    if CHECK:
        say('would', "switch Discord's Onboarding off: " + ONBOARDING_WHY)
        return
    try:
        await guild.edit_onboarding(enabled=False,
                                    reason='Thornswood setup, Member comes from #start-here (#3317)')
        say('switched', "Discord's Onboarding off: " + ONBOARDING_WHY)
    except discord.HTTPException as e:
        failed.append("could not switch Discord's Onboarding off (%s)" % refused(e))


# ONBOARDING'S DEFAULT CHANNELS. Onboarding keeps its list of default channels
# while it is off, and Discord refuses to shut @everyone out of any channel on
# that list: the build of 12 Nov 2026 left #start-here and #disboard open with
# "400 Onboarding channels must be readable by everyone", with Onboarding off.
# So before a channel is gated, the build takes every channel the plan shuts
# @everyone out of off that list, and leaves the rest of the list and every
# other Onboarding setting as they are.
def everyone_reads(mode):
    """Whether a mode lets @everyone read."""
    return mode in ('public', 'read', 'openread', 'chatread')


def plan_modes():
    """{channel name: its mode} for every text channel of the plan."""
    modes = {}
    for _cat, specs in PLAN:
        for spec in specs:
            if spec['kind'] != 'voice':
                modes.setdefault(spec['name'], spec.get('mode', 'open'))
    return modes


def onboarding_shut(guild, ob, only=None):
    """The default channels of Onboarding that the plan shuts @everyone out
       of, as (id, name). A channel the plan does not name is left alone, and
       with only, so is every channel it does not name (#6961: a run takes
       off only the channels the plan gates in that run)."""
    modes = plan_modes()
    out = []
    for cid in sorted(getattr(ob, 'default_channel_ids', None) or ()):
        ch = guild.get_channel(cid)
        name = getattr(ch, 'name', None)
        if only is not None and name not in only:
            continue
        if name in modes and not everyone_reads(modes[name]):
            out.append((cid, name))
    return out


async def keep_onboarding_channels(guild, only=None):
    try:
        ob = await guild.onboarding()
    except discord.HTTPException as e:
        failed.append("could not read Discord's Onboarding (%s)" % refused(e))
        return
    shut = onboarding_shut(guild, ob, only)
    if not shut:
        return
    what = ("#%s off Discord's Onboarding default channels, which the plan shuts "
            "@everyone out of" % ', #'.join(n for _i, n in shut))
    if CHECK:
        say('would', 'take ' + what)
        return
    # Onboarding's list keeps the id of a channel deleted since, and Discord
    # refuses the whole edit over one ("400 Invalid Form Body In
    # default_channel_ids: Unknown channel", the live build of 12 Nov, 4:03
    # PM). So the list sent back holds only channels the server still has.
    gone = set(i for i, _n in shut)
    stale = [i for i in sorted(ob.default_channel_ids)
             if i not in gone and guild.get_channel(i) is None]
    keep = [discord.Object(id=i) for i in sorted(ob.default_channel_ids)
            if i not in gone and i not in stale]
    try:
        await guild.edit_onboarding(default_channels=keep,
                                    reason='Thornswood setup, the plan gates these channels')
        say('onboarding', 'took ' + what)
        if stale:
            say('onboarding', 'and %d deleted channel(s) it still listed' % len(stale))
    except discord.HTTPException as e:
        failed.append('could not take ' + what + ' (%s)' % refused(e))


def welcome_shut(guild, ws, only=None):
    """The channels of Discord's Welcome Screen that the plan shuts @everyone
       out of, as (id, name). The live build of 12 Nov, 5:20 PM (main
       54e22c0) took #start-here and #disboard off Onboarding's default
       channels, and Discord still refused to gate them, "400 Onboarding
       channels must be readable by everyone": Discord holds every channel
       somebody new is pointed to to that rule, and the Welcome Screen of a
       Community server points to channels too."""
    modes = plan_modes()
    out = []
    for wc in getattr(ws, 'welcome_channels', None) or []:
        ch = getattr(wc, 'channel', None)
        cid = getattr(ch, 'id', None)
        name = getattr(guild.get_channel(cid), 'name', None) if cid else None
        if only is not None and name not in only:
            continue
        if name in modes and not everyone_reads(modes[name]):
            out.append((cid, name))
    return out


async def read_server_guide(guild):
    """Discord's Server Guide for the server, as Discord sends it."""
    from discord.http import Route
    return await client.http.request(
        Route('GET', '/guilds/{guild_id}/new-member-welcome', guild_id=guild.id))


# The two lists of the Server Guide that point somebody new at a channel: its
# new member actions ("Bump the server") and its resource channels.
GUIDE_LISTS = ('new_member_actions', 'resource_channels')

# Where a person changes the Server Guide. Discord keeps it from bots: the
# build of 12 Nov, 6:21 PM Mountain (main 7c0bc7c) sent it back without the
# gated channels and Discord answered "403 Bots cannot use this endpoint".
GUIDE_WHERE = 'Server Settings, Onboarding, Server Guide'


async def tell_server_guide(guild, only=None):
    """Says, as a failure, which channels the plan gates are in Discord's
       Server Guide, and any channel the server no longer has, so a person
       takes them off there before the build can gate them.

       The audit of 12 Nov, 5:55 PM Mountain (main 5a47af5) found #start-here
       and #disboard in the Server Guide, once they were off Onboarding's
       default channels and the Welcome Screen held neither, and Discord
       refuses to gate a channel there: "400 Onboarding channels must be
       readable by everyone". A bot can read the guide but not change it."""
    try:
        guide = await read_server_guide(guild)
    except discord.HTTPException as e:
        if getattr(e, 'status', None) in (403, 404):
            return
        failed.append("could not read Discord's Server Guide (%s)" % refused(e))
        return
    if not isinstance(guide, dict):
        return
    modes = plan_modes()
    drop = {}
    for key in GUIDE_LISTS:
        for entry in guide.get(key) or []:
            try:
                cid = int((entry or {}).get('channel_id') or 0)
            except (TypeError, ValueError):
                continue
            ch = guild.get_channel(cid)
            name = getattr(ch, 'name', None)
            if only is not None and name not in only:
                continue
            if ch is None:
                drop[cid] = 'a deleted channel'
            elif name in modes and not everyone_reads(modes[name]):
                drop[cid] = '#' + name
    if not drop:
        return
    failed.append("%s is in Discord's Server Guide, which bots cannot change. Take "
                  "it off by hand in %s, then build again: until then Discord "
                  "refuses to gate it" % (', '.join(sorted(set(drop.values()))),
                                          GUIDE_WHERE))


def guide_shut(guild, guide):
    """The names of the channels the plan gates that Discord's Server Guide
       names anywhere in it (its actions and its resource channels)."""
    modes = plan_modes()
    ids = set()

    def walk(x):
        if isinstance(x, dict):
            for k, v in x.items():
                if k == 'channel_id' and v:
                    ids.add(int(v))
                else:
                    walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
    walk(guide)
    out = set()
    for cid in ids:
        name = getattr(guild.get_channel(cid), 'name', None)
        if name in modes and not everyone_reads(modes[name]):
            out.add(name)
    return out


def prompt_shut(guild, ob):
    """The answers of Onboarding's questions that point to a channel the plan
       shuts @everyone out of, as 'question: answer: #channel'. The audit says
       them; the build does not rewrite Onboarding's questions."""
    modes = plan_modes()
    out = []
    for prompt in getattr(ob, 'prompts', None) or []:
        for opt in getattr(prompt, 'options', None) or []:
            for cid in sorted(getattr(opt, 'channel_ids', None) or ()):
                name = getattr(guild.get_channel(cid), 'name', None)
                if name in modes and not everyone_reads(modes[name]):
                    out.append('%s: %s: #%s' % (getattr(prompt, 'title', '?'),
                                                getattr(opt, 'title', '?'), name))
    return out


async def keep_welcome_screen(guild, only=None):
    """Takes the channels the plan gates off the Welcome Screen, before any
       channel is gated, and leaves its words, its other channels and whether
       it is on as they are. A server with no Welcome Screen is left alone."""
    try:
        ws = await guild.welcome_screen()
    except discord.HTTPException as e:
        if getattr(e, 'status', None) in (403, 404):
            return
        failed.append("could not read Discord's Welcome Screen (%s)" % refused(e))
        return
    shut = welcome_shut(guild, ws, only)
    if not shut:
        return
    what = ("#%s off Discord's Welcome Screen, which the plan shuts @everyone out of"
            % ', #'.join(n for _i, n in shut))
    if CHECK:
        say('would', 'take ' + what)
        return
    gone = set(i for i, _n in shut)
    keep = []
    for wc in ws.welcome_channels:
        cid = getattr(getattr(wc, 'channel', None), 'id', None)
        if cid in gone or guild.get_channel(cid) is None:
            continue
        keep.append(discord.WelcomeChannel(channel=wc.channel, description=wc.description,
                                           emoji=wc.emoji))
    try:
        await guild.edit_welcome_screen(welcome_channels=keep,
                                        reason='Thornswood setup, the plan gates these channels')
        say('welcome', 'took ' + what)
    except discord.HTTPException as e:
        failed.append('could not take ' + what + ' (%s)' % refused(e))


# --------------------------------------------------------------- layout --
# THE LAYOUT, WRITTEN OUT (#3317, Patrick, 22 Oct: "we also need to document
# the discord layout somewhere ... so that we dont accidentally drift using
# the script and we can quickly ask an agent a question about it").
# docs/systems/discord.md is made from ROLES and PLAN by
#
#     python3.12 bot/Apply-Discord.py --layout
#
# and bot/tests/test-3317-layout.py fails when the file and the plan differ, so the
# page is the plan in words and never a second copy that drifts. -Audit says
# where the live server differs from both.
LAYOUT_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..',
                           'docs', 'systems', 'discord.md')

# What each staff rank does, in Patrick's words of 22 Oct (#3317).
ROLE_DOES = {
    'Owner': 'Final decision with Co-Owner. Administrator.',
    'Co-Owner': 'Final decision with Owner. Administrator.',
    'Lead Dev': 'Leads the developers; on the council.',
    'Lead Gamemaster': 'Leads the gamemasters; on the council.',
    'Lead Loremaster': 'Leads the loremasters; on the council.',
    'Lead Moderator': 'Leads the moderators; on the council.',
    'Lead Content Creator': 'Leads Thornswood\'s own content; on the council.',
    'Lead Support': 'Leads support; on the council.',
    'Dev': 'Builds the game, the launcher, the site and the bot. Plays the dev build.',
    'Gamemaster': 'Runs scenes and events in the world.',
    'Trial Gamemaster': 'A gamemaster on trial; where every accepted GM starts.',
    'Loremaster': 'Makes and watches the lore, helps with events, and checks '
                  'that gamemasters keep to the lore.',
    'Moderator': 'Moderates the Discord only. No staff powers in the game.',
    'Content Creator': 'Thornswood\'s own social media and content, not '
                       'community creators.',
    'Support': 'Answers help tickets and playtest applications, and gives Playtester.',
    'Clanker': 'Every bot in the server: Thornswood, Patreon, Jockie Music, '
               'DISBOARD and any added later. A build gives it.',
    'Playtester': 'Plays the main build. Opens the Discord past Information.',
    'Member': 'Reacted to the rules in #rules, which says 18 or over and the '
              'rules accepted. Applies, opens tickets and asks in '
              '#travelers-questions.',
    'Banned': 'Takes the site and the game away (site/server.js, access.banned).',
    'Sweetroll Thief': 'A Patreon tier; Patreon gives and takes it.',
    'Thalmor Boot-Licker': 'A Patreon tier; Patreon gives and takes it.',
    'Talos Worshiper': 'A Patreon tier; Patreon gives and takes it.',
    'Milk Drinker': 'A Patreon tier; Patreon gives and takes it.',
    'Server Booster': 'Boosted the server.',
    'Patreon': 'Supports Thornswood on Patreon; Patreon gives and takes it.',
}
for _h in OFFICE_HOLDS:
    ROLE_DOES[jarl_role(_h)] = 'The seat of %s. Applied for on its own application.' % _h
for _f, _n in zip(FACTIONS, FACTION_LEADERS):
    ROLE_DOES[_n] = 'Leads %s. Applied for as Faction Leader.' % _f
for _f, _n in zip(FACTIONS, FACTION_MEMBERS):
    ROLE_DOES[_n] = 'A member of %s, in its book in the game. The bot gives and takes it.' % _f
    ROLE_DOES[_n + ' Officer'] = ('An Officer of %s: posts its announcements and '
                                  'sits in its leadership. Follows the Discord '
                                  'Officer tick on a role in its book in the game.' % _f)
ROLE_DOES['Business Owner'] = 'Owns a business book in the game. Support gives it.'

# The named permission sets, so a role's line says which and the sets are
# spelled out once.
PERMISSION_SETS = (('Administrator', ADMIN), ('council set', COUNCIL),
                   ('moderator set and Manage Channels', MODERATOR),
                   ('moderator set', MOD), ('gamemaster set', GM),
                   ('support set', SUPPORT), ('nothing of its own', NONE))

# Groups a list of role names is said in, largest first.
_GROUPS = (('everybody on staff', STAFF), ('the council', COUNCIL_ROLES),
           ('Owner and Co-Owner', OWNERS))


def _set_name(p):
    for name, q in PERMISSION_SETS:
        if p.value == q.value:
            return name
    return ', '.join(perm_names(p))


def _names_words(names):
    """A list of role names, with whole groups said by the group's name."""
    left = list(dict.fromkeys(names))
    out = []
    for label, group in _GROUPS:
        if group and all(n in left for n in group):
            out.append(label)
            left = [n for n in left if n not in group]
    return ', '.join(out + left) or 'nobody'


def _made_by(name):
    if name == 'Server Booster':
        return 'Discord'
    if name == 'Patreon':
        return 'Patreon'
    if name in PING_ROLES:
        return 'the bot (bot_pings.py)'
    return 'the build'


def _spec_name(spec):
    return spec['name'] if spec['kind'] == 'voice' else '#' + spec['name'].lower().replace(' ', '-')


def _audience_words(mode, hold=None, space=None, read_extra=(), extra=(), faction=None):
    """(reads, talks, posts) of one place, in words."""
    if mode == 'public':
        return 'everybody', 'everybody', 'everybody'
    readers, talkers, posters = mode_audience(mode, hold, space, faction)
    readers = tuple(readers) + tuple(read_extra or ())
    talkers = tuple(talkers) + tuple(extra or ())
    see = readers + talkers + posters
    if everyone_reads(mode):
        return ('everybody', _names_words(talkers + posters),
                _names_words(posters) if posters else '')
    return (_names_words(see), _names_words(talkers + posters) if talkers or posters else 'nobody',
            _names_words(posters) if posters else '')


def layout():
    """docs/systems/discord.md, from ROLES and PLAN."""
    L = []
    w = L.append
    w('# The Discord layout')
    w('')
    w('Made from `bot/Apply-Discord.py` (ROLES and PLAN) by')
    w('`python3.12 bot/Apply-Discord.py --layout`. Do not edit it by hand:')
    w('change the plan and run that, and `bot/tests/test-3317-layout.py` fails when')
    w('the two differ. `Apply-Discord.ps1 -OnBox -Audit` says where the live')
    w('server differs from this page. Issue #3317 is where it was set out.')
    w('')
    w('## The staff council')
    w('')
    w('Each staff category has a lead, and the leads are the council: they')
    w('decide together, and Owner and Co-Owner make the final call. A person')
    w('holds at most one rank in a category (Lead Dev and Dev is a double);')
    w('ranks of two categories are fine, and Owner or Co-Owner with a lead is')
    w('fine. The audit reports every double.')
    w('')
    w('Nobody on staff holds a seat of the world: a Jarl or a faction leader.')
    w('A Jarl is a faction leader with its own application, which lists only')
    w('the holds with no Jarl. The audit reports anybody holding both.')
    w('')
    w('Leads and Support hold Manage Roles and give only their own')
    w('category\'s roles (Support gives Playtester). Every staff role sits')
    w('above every other role.')
    w('')
    w('| Category | Its space | Lead | Ranks under the lead |')
    w('|---|---|---|---|')
    for c in STAFF_CATEGORIES:
        w('| %s | %s | %s | %s |' % (c[0], c[1], c[3], ', '.join(c[4])))
    w('')
    if SPACE_GUESTS:
        for sp, guests in SPACE_GUESTS.items():
            w('Holders of %s also talk in the %s space.' % (' and '.join(guests), sp))
        w('')
    w('## Roles, top of the list first')
    w('')
    w('| Role | Colour | Shown on its own | Permissions | Made by | What it is |')
    w('|---|---|---|---|---|---|')
    for name, colour, hoist, perms in ROLES:
        w('| %s | #%06X | %s | %s | %s | %s |' % (
            name, colour, 'yes' if hoist else 'no',
            'left to what makes it' if name in NOT_MADE else _set_name(perms),
            _made_by(name), ROLE_DOES.get(name, '')))
    w('')
    w('@everyone keeps what the server gives it; the build does not change it,')
    w('and the audit prints it. Every other role opens exactly the channels')
    w('below that name it.')
    w('')
    w('The bot\'s own role keeps Administrator, for a build and the rest of the')
    w('time (Patrick, 22 Oct 2026: "the bot will keep admin"). The audit counts')
    w('it holding Administrator as planned, and its going without as a')
    w('difference. What the running bot itself uses is RUN_BITS in the builder.')
    w('')
    w('### The permission sets')
    w('')
    for name, p in PERMISSION_SETS:
        if p.value:
            w('- **%s**: %s' % (name, ', '.join(perm_names(p))))
    w('')
    w('## Who a mode lets in')
    w('')
    w('Every category and channel has a mode. Reads means sees and reads back;')
    w('talks means posts as well; posts in a read only place means writes and')
    w('tidies there. A staff space mode is said for the space it names.')
    w('')
    w('| Mode | Sees | Talks | Posts |')
    w('|---|---|---|---|')
    for mode in ('public', 'read', 'membersread', 'staffbump', 'open', 'openread',
                 'chatread', 'pathfind',
                 'testersread',
                 'staff', 'staffread', 'council'):
        r, t, p = _audience_words(mode)
        w('| %s | %s | %s | %s |' % (mode, r, t, p or '-'))
    r, t, p = _audience_words('hold', 'Whiterun')
    w('| hold (Whiterun) | %s | %s | %s |' % (r, t, p or '-'))
    for mode in ('faction', 'factionread', 'factionlead'):
        r, t, p = _audience_words(mode, faction='The Companions')
        w('| %s (The Companions) | %s | %s | %s |' % (mode, r, t, p or '-'))
    for mode in ('space', 'spaceread', 'spacerules'):
        r, t, p = _audience_words(mode, space='Loremasters')
        w('| %s (Lore) | %s | %s | %s |' % (mode, r, t, p or '-'))
    w('')
    w('## Categories and channels, in order')
    w('')
    for catname, specs in PLAN:
        cmode, cspace = category_mode(catname)
        was = CATEGORY_WAS.get(catname)
        w('### %s' % catname)
        w('')
        cwho = cspace or (catname if cmode in ('hold', 'faction') else None)
        w('Category mode: %s%s.%s' % (cmode, ' (%s)' % cwho if cwho else '',
                                      ' It was %s.' % ', '.join(was) if was else ''))
        w('')
        w('| Channel | Kind | Mode | Sees | Talks | Notes |')
        w('|---|---|---|---|---|---|')
        for spec in specs:
            mode = spec.get('mode', 'open')
            r, t, p = _audience_words(mode, spec.get('hold'), spec.get('space'),
                                      spec.get('read_extra'), spec.get('extra_roles'),
                                      spec.get('faction'))
            notes = []
            if p:
                notes.append('posts: ' + p)
            if spec.get('post'):
                notes.append('written by the build from content.py %s%s' % (
                    spec['key'], ', a draft waiting on approval' if spec['key'] in C.DRAFTS
                    else ', with its Changelog thread'))
            if spec.get('make', True) is False:
                notes.append('never made by the build')
            for oc, on in spec.get('was') or ():
                notes.append('was #%s in %s' % (on, oc) if spec['kind'] != 'voice'
                             else 'was %s in %s' % (on, oc))
            if spec.get('topic'):
                notes.append('topic: ' + topic_words(spec).replace('|', '/'))
            w('| %s | %s | %s | %s | %s | %s |' % (
                _spec_name(spec), spec['kind'],
                mode + (' (%s)' % (spec.get('hold') or spec.get('faction'))
                        if spec.get('hold') or spec.get('faction') else ''),
                r, t, '; '.join(notes)))
        w('')
    if RETIRED_CATEGORIES:
        w('## Retired')
        w('')
        w('Categories retired by the plan, removed by `-Prune` once empty: %s.'
          % ', '.join(RETIRED_CATEGORIES))
        w('')
        w('Channel names the build no longer wants, removed by `-Prune`: %s.'
          % ', '.join(RETIRED))
        w('')
    roles = set(n for n, _, _, _ in ROLES)
    w('Channels never deleted by anything in the build: %s.'
      % ', '.join(sorted(set(k for k in KEEP if k not in roles))))
    w('')
    w('Roles never deleted: every Jarl, Citizen and office role, and every '
      'faction\'s Leader, member and Officer role.')
    w('')
    return '\n'.join(_with_contents(L))


def _with_contents(L):
    """The page with a Contents linking each ## heading, put before the
       first one. Every doc over 300 lines carries one
       (tests/test-4336-long-docs-contents.js), and this page is written
       here, so it is made here from the headings the page has."""
    heads = [x[3:] for x in L if x.startswith('## ')]
    if not heads:
        return L
    first = L.index('## ' + heads[0])
    toc = ['## Contents', '']
    for h in heads:
        slug = re.sub(r'[^a-z0-9 -]', '', h.lower()).replace(' ', '-')
        toc.append('- [%s](#%s)' % (h, slug))
    return L[:first] + toc + [''] + L[first:]


def _pictures(message):
    """How many pictures a message carries."""
    return sum(1 for f in getattr(message, 'attachments', None) or []
               if str(getattr(f, 'content_type', '') or '').startswith('image/')
               or str(getattr(f, 'filename', '')).lower().endswith(('.png', '.jpg', '.jpeg', '.webp', '.gif')))


def read_forums():
    """The forums the plan marks read=True, whose posts the audit prints."""
    return set(c['name'] for _, chs in PLAN for c in chs
               if c.get('kind') == 'forum' and c.get('read'))


async def post_texts(guild, names):
    """For the audit: every post (open and archived) of the forums named, each
       message oldest first with its author, when it was written and last
       edited, and its whole text, so a change is seen and read off the live
       server. Reads only. Lines, a refusal said as a line."""
    out = []
    for ch in sorted(getattr(guild, 'forums', None) or [], key=lambda c: c.position):
        if ch.name not in names:
            continue
        posts = list(getattr(ch, 'threads', None) or [])
        try:
            async for t in ch.archived_threads(limit=None):
                if all(t.id != p.id for p in posts):
                    posts.append(t)
        except discord.HTTPException as e:
            out.append('#%s: its archived posts could not be read (%s)' % (ch.name, refused(e)))
        for t in posts:
            out.append('#%s > "%s"  %s  %s' % (ch.name, t.name, t.id, t.jump_url))
            try:
                n = 0
                async for m in t.history(limit=200, oldest_first=True):
                    n += 1
                    when = m.created_at.strftime('%Y-%m-%d %H:%M UTC')
                    if m.edited_at:
                        when += ', edited ' + m.edited_at.strftime('%Y-%m-%d %H:%M UTC')
                    out.append('  message %d  %s  by %s  %d picture(s)  %s'
                               % (n, m.id, m.author.display_name, _pictures(m), when))
                    out.extend('    | ' + s for s in (m.content or '').split('\n'))
            except discord.HTTPException as e:
                out.append('  could not be read (%s)' % refused(e))
    return out


async def picture_places(guild):
    """For the audit: each forum post (open and archived) with its id, its
       pictures and messages among its first 50, and its link; then each text
       channel with pictures in its last 100 messages, with the message that
       has the most. Reads only. Lines, a refusal said as a line."""
    out = []
    for ch in sorted(getattr(guild, 'forums', None) or [], key=lambda c: c.position):
        posts = list(getattr(ch, 'threads', None) or [])
        try:
            async for t in ch.archived_threads(limit=None):
                if all(t.id != p.id for p in posts):
                    posts.append(t)
        except discord.HTTPException as e:
            out.append('#%s: its archived posts could not be read (%s)' % (ch.name, refused(e)))
        if not posts:
            out.append('#%s: no posts' % ch.name)
        for t in posts:
            pics = msgs = 0
            try:
                async for m in t.history(limit=50, oldest_first=True):
                    msgs += 1
                    pics += _pictures(m)
            except discord.HTTPException as e:
                out.append('#%s > "%s": could not be read (%s)' % (ch.name, t.name, refused(e)))
                continue
            out.append('#%s > "%s"  %s  %d picture(s) in %d message(s)  %s'
                       % (ch.name, t.name, t.id, pics, msgs, t.jump_url))
    for ch in sorted(getattr(guild, 'text_channels', None) or [], key=lambda c: (c.category.position if c.category else -1, c.position)):
        pics, best = 0, None
        try:
            async for m in ch.history(limit=100):
                n = _pictures(m)
                pics += n
                if n and (best is None or n > best[0]):
                    best = (n, m.jump_url)
        except discord.HTTPException:
            continue
        if pics:
            out.append('#%s  %d picture(s) in its last 100 messages, %d in one at %s'
                       % (ch.name, pics, best[0], best[1]))
    return out


async def audit(guild):
    """Says, and changes nothing. See AUDIT at the top."""
    have = dict((r.name, r) for r in guild.roles)
    roles = dict((n, have[n]) for n, _, _, _ in ROLES if n in have)
    planned = dict((n, p) for n, _, _, p in ROLES)
    bad = [0]

    def line(what):
        print('  ' + what, flush=True)

    def off(what):
        bad[0] += 1
        line('DIFFERS  ' + what)

    print('\n  Audit of %s, read only\n' % guild.name, flush=True)

    print('  The bot', flush=True)
    me = guild.me
    mine = me.guild_permissions
    # It keeps Administrator (#3317, Patrick, 22 Oct 2026: "the bot will keep
    # admin"), so holding it is as planned and going without it is not.
    if mine.administrator:
        line('the bot holds Administrator, which it keeps')
    else:
        off('the bot does not hold Administrator, which it keeps (#3317): tick '
            'it on its role')
        extra, missing = perm_diff(mine, discord.Permissions(RUN_PERMISSIONS))
        if missing:
            off('the bot is missing ' + ', '.join(missing))
    line('its roles: ' + ', '.join(r.name for r in me.roles if r != guild.default_role))

    print('\n  @everyone', flush=True)
    line('server wide: ' + (', '.join(perm_names(guild.default_role.permissions)) or 'nothing'))
    _, missing = perm_diff(guild.default_role.permissions, PLAIN)
    if missing:
        off('@everyone is missing %s server wide, which every read and public '
            'channel leans on; a build gives it back' % ', '.join(missing))
    on = await onboarding_on(guild)
    if on is True:
        off("Discord's Onboarding is on; " + ONBOARDING_WHY + '. A build switches it off')
    elif on is not False:
        off("Discord's Onboarding could not be read (%s)" % on)
    try:
        ob = await guild.onboarding()
        for _i, name in onboarding_shut(guild, ob):
            off("#%s is a default channel of Discord's Onboarding, so Discord refuses "
                "to shut @everyone out of it as the plan does; a build takes it off "
                "that list" % name)
        for cid in sorted(getattr(ob, 'default_channel_ids', None) or ()):
            if guild.get_channel(cid) is None:
                off("Discord's Onboarding still lists channel %d, which the server no "
                    "longer has; a build leaves it off the list it sends back" % cid)
        for where in prompt_shut(guild, ob):
            off("an Onboarding answer points to a channel the plan gates, which "
                "Discord then refuses to gate: %s" % where)
    except discord.HTTPException as e:
        off("Discord's Onboarding default channels could not be read (%s)" % refused(e))
    # The Server Guide (Server Settings, Onboarding, Server Guide) points
    # people at channels as well, and discord.py has no call for it, so it
    # is read here, read only, to see whether it names a gated channel.
    try:
        for name in sorted(guide_shut(guild, await read_server_guide(guild))):
            off("#%s is in Discord's Server Guide, so Discord refuses to shut "
                "@everyone out of it as the plan does; a person takes it off in "
                "%s, which bots cannot change" % (name, GUIDE_WHERE))
    except discord.HTTPException as e:
        if getattr(e, 'status', None) not in (403, 404):
            off("Discord's Server Guide could not be read (%s)" % refused(e))
    try:
        for _i, name in welcome_shut(guild, await guild.welcome_screen()):
            off("#%s is on Discord's Welcome Screen, so Discord refuses to shut "
                "@everyone out of it as the plan does; a build takes it off" % name)
    except discord.HTTPException as e:
        if getattr(e, 'status', None) not in (403, 404):
            off("Discord's Welcome Screen could not be read (%s)" % refused(e))

    print('\n  Roles against the plan', flush=True)
    for name, _, _, want in ROLES:
        r = roles.get(name)
        if r is None:
            if name not in NOT_MADE:
                off('role %s is not on the server' % name)
            continue
        if name in NOT_MADE or getattr(r, 'managed', False):
            continue
        extra, missing = perm_diff(r.permissions, want)
        if extra:
            off('role %s holds more than the plan: %s' % (name, ', '.join(extra)))
        if missing:
            off('role %s is missing %s' % (name, ', '.join(missing)))
    for r in guild.roles:
        if (r.name not in planned and r != guild.default_role
                and not getattr(r, 'managed', False)):
            off('role %s is not in the plan, holds %s, %d member(s)'
                % (r.name, ', '.join(perm_names(r.permissions)) or 'nothing',
                   len(r.members)))

    print('\n  Who holds each staff rank', flush=True)
    staff_names = []
    for _, names in STAFF_RANKS:
        staff_names += list(names)
    for n in staff_names:
        r = have.get(n)
        if r is not None:
            line('%s: %s' % (n, ', '.join(sorted(_who(m) for m in r.members)) or 'nobody'))
    for n in ('Playtester', 'Member', 'Banned'):
        r = have.get(n)
        if r is not None:
            line('%s: %d member(s)' % (n, len(r.members)))
    # Who holds the two gate roles, by name (Patrick, 12 Nov: some people hold
    # Member who should not). Nothing in the bot gives Member yet (#5841), so
    # every Member was given by hand or by the onboarding of September, and
    # the names are the only way to check them. The audit's output is sealed
    # to the session that asked for it (Box-Run.ps1).
    staff_held = set(staff_names)
    for n in ('Playtester', 'Member'):
        r = have.get(n)
        if r is None:
            continue
        line('%s, by name: %s' % (n, ', '.join(sorted(_who(m) for m in r.members)) or 'nobody'))
    member, tester = have.get('Member'), have.get('Playtester')
    if member is not None:
        only = [m for m in member.members
                if (tester is None or tester not in m.roles)
                and not any(x.name in staff_held for x in m.roles)]
        line('Member and neither Playtester nor staff, so %s only: %d (%s)'
             % (_seen_by('Member'), len(only),
                ', '.join(sorted(_who(m) for m in only)) or 'nobody'))
    nobody = [m for m in guild.members
              if not getattr(m, 'bot', False)
              and not [x for x in m.roles if x != guild.default_role]]
    line('no role at all, so %s only: %d' % (_seen_by(None), len(nobody)))
    for m, cat, held in doubles(guild.members):
        off('%s holds %s, two ranks of %s' % (_who(m), ' and '.join(held), cat))
    for m, staff, seats in seat_clashes(guild.members):
        off('%s is on staff (%s) and holds %s; staff hold no seat'
            % (_who(m), ', '.join(staff), ', '.join(seats)))

    print('\n  Role order against the plan', flush=True)
    for hi, lo in order_slips(have):
        off('role %s sits below %s; the plan has it above' % (hi, lo))

    # How Discord numbers the roles, as it is (#3317). The build of 22 Oct
    # asked for the plan's order in one request and Discord refused it with
    # Missing Permissions; these are the numbers that request is made of.
    print('\n  How Discord numbers the roles', flush=True)
    for w in role_numbers(guild):
        line(w)
    order = role_order(guild, roles)
    top = getattr(getattr(guild, 'me', None), 'top_role', None)
    if order is None:
        line('a build would ask for no role to move')
    elif top is None:
        line('a build would ask for %d roles, but the bot\'s own role is not known' % len(order))
    else:
        at = role_positions(order, top.position - 1)
        if at is None:
            off('the %d roles under the bot do not fit in the %d positions under '
                'its role, even sharing them' % (len(order), top.position - 1))
        else:
            line('a build would ask for positions 1 to %d under the bot\'s %d, '
                 '%d roles sharing a position, top first: %s'
                 % (max(at.values()), top.position, len(order) - len(set(at.values())),
                    ', '.join('%s %d' % (r.name, at[r]) for r in order)))

    print('\n  Categories and channels against the plan', flush=True)
    ours = set()
    docs = []
    topics = []
    indexes = []
    for catname, specs in PLAN:
        cat = discord.utils.get(guild.categories, name=catname) if catname else None
        if catname and cat is None:
            off('category %s is not on the server' % catname)
            continue
        if cat is not None:
            want_ow = category_overwrites(guild, catname, roles)
            for d in overwrite_diff(guild, cat.overwrites,
                                    with_members(cat.overwrites, want_ow)):
                off('category %s, %s' % (catname, d))
        for spec in specs:
            kind = spec['kind']
            want = spec['name'].lower().replace(' ', '-') if kind != 'voice' else spec['name']
            ours.add((catname, want.lower()))
            ch = None
            for c in guild.channels:
                if c.name == want and getattr(c, 'category', None) == cat:
                    ch = c
                    break
            if ch is None:
                if spec.get('make', True):
                    off('#%s is not in %s' % (want, catname))
                continue
            if spec.get('post') and spec.get('key') not in C.DRAFTS:
                docs.append((ch, spec['key']))
            if spec.get('index'):
                indexes.append((ch, spec['index']))
            if kind != 'voice':
                topics.append((ch, spec))
            # A member's own overwrite is kept by the build, so it is not a
            # difference either.
            plan = with_members(ch.overwrites, spec_overwrites(guild, spec, roles))
            for d in overwrite_diff(guild, ch.overwrites, plan):
                off('#%s, %s' % (want, d))
    for c in guild.channels:
        if isinstance(c, discord.CategoryChannel):
            continue
        cat = getattr(c, 'category', None)
        if (getattr(cat, 'name', None), c.name.lower()) in ours:
            continue
        where = getattr(cat, 'name', 'no category')
        if c.name.lower() in KEEP:
            # #staff-updates and the like: kept by name, never made by PLAN.
            line('#%s in %s is kept by name and not made by the plan' % (c.name, where))
        else:
            off('#%s in %s is not in the plan' % (c.name, where))

    # Every channel's description (#3317, Patrick, 23 Oct: "We also need to
    # go through and fix old descriptions"): the plan's, mentions and all,
    # and none naming a channel that is gone, the plan's or not.
    print('\n  Channel topics', flush=True)
    for ch, spec in topics:
        live = getattr(ch, 'topic', None) or ''
        want = topic_text(guild, spec) or ''
        if not spec.get('topic'):
            if live:
                off('#%s has a topic the plan does not set: "%s"' % (ch.name, live))
        elif live != want:
            off('#%s has the topic "%s"; the plan has "%s"' % (ch.name, live, want))
    for c in guild.channels:
        for i in gone_mentions(guild, getattr(c, 'topic', None)):
            off('#%s\'s topic names a channel that is gone (<#%d>, which Discord '
                'shows as #unknown)' % (c.name, i))

    # Every doc keeps its changelog (#3317), and the post links it (#3336).
    print('\n  Changelogs', flush=True)
    for ch, key in docs:
        for d in await changelog_drift(ch, key, getattr(me, "id", None)):
            off('#%s, %s' % (ch.name, d))
        # What the bot keeps there sits under the words (26 Nov 2026).
        for d in await kept_drift(ch, getattr(me, "id", None)):
            off('#%s, %s' % (ch.name, d))

    # A forum's index post, and the forum's one pin on it (#7535).
    print('\n  Index posts', flush=True)
    for ch, title in indexes:
        differences = await index_drift(ch, title, getattr(me, 'id', None))
        if not differences:
            line('#%s, its index post is pinned' % ch.name)
        for d in differences:
            off('#%s, %s' % (ch.name, d))

    # The sidebar's order (#3317, keep_order).
    moved = order_wanted(guild)
    if moved:
        off('%d categories and channels are out of the plan\'s order; a build '
            'puts them back' % len(moved))

    # The sidebar as the live server has it, with each id (29 Nov 2026,
    # Patrick on q-6961-restore-hand-edits: "I want it all put back and the
    # plan updated"). A hand order, or a channel made or moved by hand, is
    # written into the plan from this, and nothing else says a channel's id.
    print('\n  The sidebar as the live server has it, top first', flush=True)
    for w in live_sidebar(guild):
        line(w)

    # Where the pictures are (#7523): every forum post, and each text channel
    # whose last 100 messages hold any, with links, so a post such as the one
    # holding the Hold Hierarchy flyers can be found and written into without
    # asking anybody for its link. Reads only.
    print('\n  Forum posts and pictures, with links', flush=True)
    for w in await picture_places(guild):
        line(w)

    # The posts of the forums the plan marks read (#7523), in full, so the
    # laws written there are read off the server and nobody pastes them.
    print('\n  The posts of %s, in full' % ', '.join('#' + n for n in sorted(read_forums())), flush=True)
    for w in await post_texts(guild, read_forums()):
        line(w)

    # Who changed what, from Discord's own audit log (#6961), so a hand edit
    # can be written into the plan and what a run undid can be put back.
    # Only said; none of it is a difference.
    print("\n  Discord's audit log, the last %d days: channels, permissions and "
          "roles, oldest first" % AUDIT_LOG_DAYS, flush=True)
    try:
        logged = await audit_log_lines(guild)
        for w in logged:
            line(w)
        if not logged:
            line('nothing')
    except discord.HTTPException as e:
        line("Discord's audit log could not be read (%s)" % refused(e))

    # Who deleted a forum post, for as long as Discord keeps it (#8128). The
    # bot keeps a record of each post it makes in #test-tasks,
    # #dev-test-tasks and #known-issues; a post somebody else deletes leaves
    # that record standing, so this says who took each one down and when.
    print("\n  Forum posts and threads deleted, the last %d days (all Discord "
          "keeps), oldest first" % THREAD_LOG_DAYS, flush=True)
    try:
        gone = await thread_delete_lines(guild)
        for w in gone:
            line(w)
        if not gone:
            line('nothing')
    except discord.HTTPException as e:
        line("Discord's audit log could not be read (%s)" % refused(e))

    # What bot.env.json is written with (#3317): Install-Bot takes these as
    # they are, and nothing else on the server says a role's id.
    print('\n  Role ids, for bot.env.json', flush=True)
    for name, _, _, _ in ROLES:
        r = roles.get(name)
        if r is not None:
            line('%s: %s' % (name, r.id))
    for what, names in (('-StaffRoles', TICKET_STAFF), ('-UpperStaffRoles', COUNCIL_ROLES)):
        ids = [str(roles[n].id) for n in names if n in roles]
        gone = [n for n in names if n not in roles]
        line("Install-Bot %s '%s'%s" % (what, ','.join(ids),
             ('  (not on the server yet: ' + ', '.join(gone) + ')') if gone else ''))

    print('\n  %d difference(s). Nothing was changed.\n' % bad[0], flush=True)
    return bad[0]


# THE ORDER (#3317, Patrick, 22 Oct: "better organize where each category
# goes on the left side", and "each channel under every category is in an
# order that makes sense"; page card q-3317-discord-order). The sidebar is
# PLAN's order: its categories top to bottom, and each category's channels as
# they are listed there. Discord draws a category's text channels (forums and
# announcements with them) above its voice rooms whatever their positions, so
# each of the two is put in order among its own. A category or a channel the
# plan does not name keeps its place after the planned ones, in the order it
# had.

def _is_voice(ch):
    return getattr(ch, 'type', None) in (discord.ChannelType.voice,
                                         discord.ChannelType.stage_voice)


def _in_order(have, names, name_of):
    """have, sorted as Discord shows them, put in the order names gives, with
       anything names does not hold after, as it was."""
    rank = dict((n, i) for i, n in enumerate(names))
    planned = sorted((c for c in have if name_of(c) in rank), key=lambda c: rank[name_of(c)])
    return planned + [c for c in have if name_of(c) not in rank]


def live_sidebar(guild):
    """The live server's categories and channels in the order its sidebar
       shows them, top first, as lines of words: each category, then its
       text channels and its voice rooms under it, each with its id. Channels
       in no category come first, as Discord shows them."""
    def shown(places):
        return sorted(places, key=lambda c: (c.position, c.id))

    def under(cat):
        mine = [ch for ch in guild.channels
                if not isinstance(ch, discord.CategoryChannel)
                and getattr(ch, 'category', None) == cat]
        return (shown(ch for ch in mine if not _is_voice(ch))
                + shown(ch for ch in mine if _is_voice(ch)))

    out = []
    for ch in under(None):
        out.append('  %s%s  %d' % ('' if _is_voice(ch) else '#', ch.name, ch.id))
    for cat in shown(guild.categories):
        out.append('%s  %d' % (cat.name, cat.id))
        for ch in under(cat):
            out.append('  %s%s  %d' % ('' if _is_voice(ch) else '#', ch.name, ch.id))
    return out


def order_wanted(guild):
    """[(category or channel, position)] for every place whose position has to
       change for the sidebar to be PLAN's order. Empty when it already is.
       A list of places is written whole when any one of them is out of
       place, positions 0 up, which is how Discord's own client sends it."""
    def shown(places):
        return sorted(places, key=lambda c: (c.position, c.id))

    moves = []
    cats = shown(guild.categories)
    want = _in_order(cats, [c for c, _ in PLAN if c], lambda c: c.name)
    if want != cats:
        moves += [(c, i) for i, c in enumerate(want)]
    for catname, specs in PLAN:
        cat = discord.utils.get(guild.categories, name=catname)
        if cat is None:
            continue
        mine = [ch for ch in guild.channels
                if not isinstance(ch, discord.CategoryChannel)
                and getattr(ch, 'category', None) == cat]
        names = [sp['name'] if sp['kind'] == 'voice' else sp['name'].lower().replace(' ', '-')
                 for sp in specs]
        for voice in (False, True):
            have = shown(ch for ch in mine if _is_voice(ch) == voice)
            want = _in_order(have, names, lambda ch: ch.name)
            if want != have:
                moves += [(ch, i) for i, ch in enumerate(want)]
    return moves


async def set_positions(guild, positions):
    """Every position in one request, the one Discord's client sends when a
       category is dragged. discord.py's own move() sends it per channel."""
    await guild._state.http.bulk_channel_update(
        guild.id, [{'id': p.id, 'position': n} for p, n in positions],
        reason='Thornswood setup, the order in the plan')


async def open_threads(guild, *, forum_id=None):
    """The law index needs the posts of one forum and reports a read
       failure itself (#7535). For channel removal, count the open threads
       by parent and return None on failure so no tickets are lost (#3317)."""
    try:
        threads = await guild.active_threads()
    except discord.HTTPException as e:
        if forum_id is not None:
            raise
        say('note', 'the open threads could not be listed (%s)' % refused(e))
        return None
    if forum_id is not None:
        return [t for t in threads if t.parent_id == forum_id]
    out = {}
    for t in threads:
        out[t.parent_id] = out.get(t.parent_id, 0) + 1
    return out


async def why_kept(ch, busy, messages=False):
    """Why the build leaves a channel it would otherwise delete, in words, or
       None when nothing goes with it. The one check both of the build's
       channel deletes go through (#4492): -Prune's of a channel the plan no
       longer has, and the rebuild of a text channel as the forum the plan
       wants. busy is open_threads()'s answer, None when Discord would not
       list the threads, which is never taken as none open.

       messages=True leaves a channel that holds any message too. The rebuild
       asks for it: the channel's name stays in the plan, so what is written
       in it is somebody's (#bugs, #character-introductions and #tales, made
       as text channels before Community). The prune list does not: a
       channel the plan retired, such as the old ticket dropdown or closed
       ticket log, holds messages by design and goes once no thread is open
       in it."""
    if busy is None:
        return ('Discord would not say which threads are open, and an open '
                'ticket would go with it')
    if busy.get(ch.id):
        return '%d thread(s) still open in it' % busy[ch.id]
    if messages:
        try:
            async for _m in ch.history(limit=1):
                return 'it holds messages, which would go with it'
        except discord.HTTPException as e:
            return 'its messages could not be read (%s)' % refused(e)
    return None


async def keep_order(guild):
    moves = order_wanted(guild)
    if not moves:
        return
    what = '%d categories and channels into the plan\'s order' % len(moves)
    if CHECK:
        say('would move', what)
        return
    try:
        await set_positions(guild, moves)
        say('moved', what)
    except discord.HTTPException as e:
        failed.append('the order was not set (%s)' % refused(e))


async def rename_category(guild, catname):
    """The category catname used to be (CATEGORY_WAS), renamed to it, so its
       channels and their ids stay where they are (#3317). Under -Check it is
       only said, and the old category is handed back so the rest of the
       check reads the channels in it."""
    for old in CATEGORY_WAS.get(catname, ()):
        cat = discord.utils.get(guild.categories, name=old)
        if cat is None:
            continue
        what = 'category %s becomes %s' % (old, catname)
        if CHECK:
            say('would rename', what)
            return cat
        try:
            await cat.edit(name=catname, reason='Thornswood setup, renamed by the plan')
            say('renamed', what)
            return cat
        except discord.HTTPException as e:
            failed.append('%s (%s)' % (what, refused(e)))
            return cat
    return None


# ------------------------------------------------------------ the record --
# CHANGES ONLY, AND HAND EDITS KEPT (#6961, Patrick, 26 Nov 2026: "Setup is
# already done so I don't know why it's called setup and why it resets up
# the whole fucking server every time we make a slight change", and "sometimes
# it reverts changes we made manualy"). Until then every run made the live
# server the whole plan, because nothing said what the last run had applied.
# The run of 26 Nov 2026, the first since Patrick's 16 Nov decision to open
# the read channels, carried that decision and also put 48 channels and
# categories back in the plan's order and took Member's own member-list
# group away, both set by hand.
#
# Now a run reads the record of the plan it last applied (RECORD, a file the
# box keeps in the bot's data folder), works out what the plan says now (plan_state),
# and asks Discord only for what differs between the two: one role's
# overwrite on one channel, one topic, one post, one new channel put under
# the channel the plan has above it. Whatever the plan did not change is left
# as the live server has it, hand edits included, and the run lists where the
# live server differs from the plan there, so a hand edit worth keeping can
# be written into the plan. The record moves on only when the whole run went
# through, so whatever Discord refused is asked for again next time.
#
# -Record (RECORD_NOW) writes this plan as the record and asks Discord
# nothing, for the one time a record starts: when the live server already is
# this plan (-Audit says 0 differences). -Whole (WHOLE) is the build as it
# was, which makes the live server the whole plan, for a server made from
# nothing.
RECORD = os.environ.get('DISCORD_RECORD', '').strip()
RECORD_NOW = os.environ.get('DISCORD_RECORD_NOW', '') == '1'
WHOLE = os.environ.get('DISCORD_WHOLE', '') == '1'
# The commit the run is from, written into the record so it says which plan
# it holds. Setup on the box hands it in.
COMMIT = os.environ.get('DISCORD_COMMIT', '').strip()
OLD = None          # the record, read before the bot logs in

EVERYONE = '@everyone'
THE_BOT = '@bot'


class _Name(object):
    """A role, @everyone or the bot by its name alone: what plan_state hands
       overwrites() in place of the live ones, so the plan's overwrites are
       worked out without Discord."""
    def __init__(self, name):
        self.name = name

    def __hash__(self):
        return hash(('_Name', self.name))

    def __eq__(self, other):
        return isinstance(other, _Name) and other.name == self.name


class _AnyRole(dict):
    """Every role the plan names, found by name, whether ROLES makes it or
       not (a channel's extra_roles may name one it does not)."""
    def get(self, name, default=None):
        return self.setdefault(name, _Name(name))


def place_key(catname, spec):
    """A planned channel's name in the record: its category and its name as
       Discord holds it, so a move to another category is a new place."""
    want = spec['name'] if spec['kind'] == 'voice' else spec['name'].lower().replace(' ', '-')
    return '%s/%s' % (catname or '', want)


def _place_name(key):
    return key.split('/', 1)[1]


def _ow_json(ow):
    """{target name: [allow, deny]} of an overwrites() map made of _Name."""
    out = {}
    for t, o in ow.items():
        a, d = o.pair()
        out[t.name] = [a.value, d.value]
    return out


def _staff_channel_id():
    try:
        with open(STAFF_CHANNEL_FILE, encoding='utf-8') as f:
            return f.read().strip()
    except OSError:
        return ''


def plan_state():
    """Everything the plan sets, by name, as plain JSON: what the record
       holds and what a run compares it with. Asks Discord nothing."""
    g = types.SimpleNamespace(default_role=_Name(EVERYONE), me=_Name(THE_BOT), roles=[])
    roles = _AnyRole()
    places = {}
    order = {}
    for catname, specs in PLAN:
        if catname:
            places[catname] = {'kind': 'category',
                               'overwrites': _ow_json(category_overwrites(g, catname, roles))}
        order[catname or ''] = [_place_name(place_key(catname, s)) for s in specs]
        for spec in specs:
            places[place_key(catname, spec)] = {
                'kind': spec['kind'],
                'make': bool(spec.get('make', True)),
                'topic': spec.get('topic') or '',
                'overwrites': _ow_json(spec_overwrites(g, spec, roles)),
            }
    posts = {}
    for key in doc_keys():
        if key in C.DRAFTS or key not in C.DOCS:
            continue
        posts[key] = {'words': doc_with_footer(key), 'changes': change_lines(key)}
    return {
        'roles': dict((n, {'permissions': p.value, 'hoist': bool(h), 'colour': c})
                      for n, c, h, p in ROLES),
        'role_order': [n for n, _, _, _ in ROLES],
        'everyone': PLAIN.value,
        'categories': [c for c, _ in PLAN if c],
        'order': order,
        'places': places,
        'posts': posts,
        'server': {
            'onboarding': 'off',
            'join_message': 'off, boosts said',
            'afk': 'AFK after five minutes',
            'notices': _staff_channel_id(),
        },
    }


STATE_PARTS = ('roles', 'role_order', 'everyone', 'categories', 'order',
               'places', 'posts', 'server')


def read_record(path):
    """The record at path, or None when there is none. A record that cannot
       be read is a ValueError: guessing what was applied is how a run
       comes to undo hand edits."""
    if not os.path.exists(path):
        return None
    with open(path, encoding='utf-8') as f:
        rec = json.load(f)
    missing = [p for p in STATE_PARTS if p not in rec]
    if missing:
        raise ValueError('the record at %s has no %s' % (path, ', '.join(missing)))
    return rec


def write_record(path, state):
    """The record, written whole or not at all."""
    import datetime
    rec = dict(state)
    rec['commit'] = COMMIT
    rec['applied'] = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d %H:%M UTC')
    folder = os.path.dirname(path)
    if folder:
        os.makedirs(folder, exist_ok=True)
    tmp = path + '.new'
    with open(tmp, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(rec, f, indent=1, sort_keys=True)
    os.replace(tmp, path)


def renamed_from(catname, spec, oldp, newp):
    """The record's key for a channel the plan renamed or moved since the
       record: the first of its was places that the record holds and the
       plan no longer has. None when there is none, and the channel is the
       record's under its own name.

       Its own name is not enough when two channels swap names: #updates
       became #announcements and #news became #updates (28 Nov 2026), so
       the record's Information/updates is the channel now called
       #announcements, and the record's Information/news is what the plan
       calls updates now. Read by name alone, the new #updates would be
       compared with the old one and looked for under a name nothing has
       yet, and #news would never be renamed."""
    for old_cat, old_name in spec.get('was') or ():
        k = place_key(old_cat, dict(spec, name=old_name))
        if k in oldp and k not in newp:
            return k
    return None


def renames_first(catname, specs):
    """specs, each that was renamed from a name another spec of this
       category now has first, so a swap of two names (#updates to
       #announcements, #news to #updates, 28 Nov 2026) renames the one
       holding the name before the other takes it."""
    names = set(s['name'] for s in specs)
    first = [s for s in specs
             if any(oc == catname and on in names and on != s['name']
                    for oc, on in s.get('was') or ())]
    return first + [s for s in specs if s not in first]


def record_of(catname, spec, oldp, newp):
    """(the record's entry for this planned channel or None, and the was
       key it is under or None)."""
    was = renamed_from(catname, spec, oldp, newp)
    if was is not None:
        return oldp[was], was
    return oldp.get(place_key(catname, spec)), None


def plan_changes(old, new):
    """Every part of the plan that differs between the record and now, in
       words, top of the server first. [] when the plan has not changed."""
    out = []
    for name, _, _, _ in ROLES:
        o, w = old['roles'].get(name), new['roles'][name]
        if o is None:
            out.append('role %s is new' % name)
        elif o != w:
            out.append('role %s: %s' % (name, ', '.join(
                k for k in ('permissions', 'hoist', 'colour') if o.get(k) != w.get(k))))
    for name in sorted(set(old['roles']) - set(new['roles'])):
        out.append('role %s left the plan' % name)
    if old['role_order'] != new['role_order']:
        out.append('the order of the roles')
    if old['everyone'] != new['everyone']:
        out.append("@everyone's server wide permissions")
    if old['categories'] != new['categories']:
        out.append('the order of the categories')
    for cat in new['order']:
        if old['order'].get(cat) != new['order'][cat] and cat in old['order']:
            out.append('the order of the channels in %s' % (cat or 'no category'))
    was_of = {}
    for catname, specs in PLAN:
        for spec in specs:
            r = renamed_from(catname, spec, old['places'], new['places'])
            if r is not None:
                was_of[place_key(catname, spec)] = r
    for key in sorted(new['places']):
        o, w = old['places'].get(was_of.get(key, key)), new['places'][key]
        what = ('category ' + key) if w['kind'] == 'category' else '#' + key
        if o is None:
            out.append('%s is new' % what)
            continue
        if key in was_of:
            out.append('#%s is #%s renamed' % (key, was_of[key]))
        for name in sorted(set(o['overwrites']) | set(w['overwrites'])):
            if o['overwrites'].get(name) != w['overwrites'].get(name):
                out.append('%s, %s: %s' % (what, name, pair_words(w['overwrites'].get(name))))
        for k in ('topic', 'kind', 'make'):
            if o.get(k) != w.get(k):
                out.append('%s: its %s' % (what, k))
    for key in sorted(set(old['places']) - set(new['places']) - set(was_of.values())):
        out.append('%s left the plan' % key)
    for key in sorted(new['posts']):
        if old['posts'].get(key) != new['posts'][key]:
            out.append('the post %s' % key)
    for k in sorted(new['server']):
        if old['server'].get(k) != new['server'][k]:
            out.append('the server setting %s' % k)
    return out


def pair_words(pair):
    """An overwrite of the record, [allow, deny], in words."""
    if pair is None:
        return 'no overwrite'
    a = perm_names(discord.Permissions(pair[0]))
    d = perm_names(discord.Permissions(pair[1]))
    bits = []
    if a:
        bits.append('allows ' + ', '.join(a))
    if d:
        bits.append('denies ' + ', '.join(d))
    return '; '.join(bits) or 'an empty overwrite'


def _target(guild, name, roles=None):
    """The live role, @everyone or bot an overwrite of the record is for."""
    if name == EVERYONE:
        return guild.default_role
    if name == THE_BOT:
        return guild.me
    r = (roles or {}).get(name) if roles else None
    return r if r is not None else discord.utils.get(guild.roles, name=name)


async def change_overwrites(place, old, new, what, roles=None):
    """The overwrites the plan changed on one category or channel, target by
       target, and nothing else on it: an overwrite the plan did not change
       stays as the live server has it, set by hand or not."""
    guild = place.guild
    live = dict(getattr(place, 'overwrites', {}) or {})
    full = dict(live)
    said = []
    for name in sorted(set(old) | set(new)):
        if old.get(name) == new.get(name):
            continue
        t = _target(guild, name, roles)
        if t is None:
            say('note', '%s: the plan changed the overwrite of %s, which is not '
                'on the server' % (what, name))
            continue
        if name in new:
            full[t] = discord.PermissionOverwrite.from_pair(
                discord.Permissions(new[name][0]), discord.Permissions(new[name][1]))
        else:
            full.pop(t, None)
        said.append('%s %s' % (name, pair_words(new.get(name))))
    if not said:
        return
    if not overwrite_diff(guild, live, full):
        say('same', '%s already has it: %s' % (what, '; '.join(said)))
        return
    if CHECK:
        for s in said:
            say('would change', '%s, %s' % (what, s))
        return
    try:
        await place.edit(overwrites=full, reason='Thornswood plan change, these overwrites only')
        for s in said:
            say('access', '%s, %s' % (what, s))
    except discord.HTTPException as e:
        failed.append('%s kept its old overwrites (%s)' % (what, refused(e)))


def _merged(have, old_names, new_names, name_of):
    """have, as the sidebar or the role list shows it, with only what the
       plan changed moved: a name new to the plan goes straight under the
       one the plan has above it, and the rest stay where they are. When the
       plan changed the order of names it already had, those take the plan's
       order among the places they hold."""
    common_old = [n for n in old_names if n in new_names]
    common_new = [n for n in new_names if n in old_names]
    if common_old != common_new:
        return _in_order(have, new_names, name_of)
    added = [n for n in new_names if n not in old_names]
    order = [c for c in have if name_of(c) not in added]
    for n in added:
        c = next((c for c in have if name_of(c) == n), None)
        if c is None:
            continue
        i = new_names.index(n)
        above = [p for p in new_names[:i] if any(name_of(x) == p for x in order)]
        if above:
            at = next(j for j, x in enumerate(order) if name_of(x) == above[-1]) + 1
        else:
            at = 0
        order.insert(at, c)
    return order


def order_changes(guild, old, new):
    """[(category or channel, position)] for the places whose position the
       plan's change moves, as order_wanted gives them; empty when the plan
       moved nothing."""
    def shown(places):
        return sorted(places, key=lambda c: (c.position, c.id))

    moves = []
    cats = shown(guild.categories)
    want = _merged(cats, old['categories'], new['categories'], lambda c: c.name)
    if want != cats:
        moves += [(c, i) for i, c in enumerate(want)]
    for catname, _specs in PLAN:
        before = old['order'].get(catname or '')
        after = new['order'][catname or '']
        if before is None or before == after or not catname:
            continue
        cat = discord.utils.get(guild.categories, name=catname)
        if cat is None:
            continue
        mine = [ch for ch in guild.channels
                if not isinstance(ch, discord.CategoryChannel)
                and getattr(ch, 'category', None) == cat]
        for voice in (False, True):
            have = shown(ch for ch in mine if _is_voice(ch) == voice)
            want = _merged(have, before, after, lambda ch: ch.name)
            if want != have:
                moves += [(ch, i) for i, ch in enumerate(want)]
    return moves


async def change_roles(guild, old, new):
    """The roles the plan changed: a role new to it made (or found under its
       old name) and put under the plan role above it, and a changed role
       given only what changed. {name: role} of the plan's live roles."""
    have = dict((r.name, r) for r in guild.roles)
    out = {}
    made = set()
    for name, colour, hoist, perms in ROLES:
        o, w = old['roles'].get(name), new['roles'][name]
        r = have.get(name)
        if o is None and r is None:
            r = await rename_role(have, name)
        if r is not None:
            have[name] = out[name] = r
        if o is None:
            if r is not None:
                await keep_role(r, hoist, perms)
                await drop_old_role(have, name)
                continue
            if name in NOT_MADE:
                say('note', 'there is no ' + name + ' role, and Discord, Patreon '
                    'or the bot makes that one, not this')
                continue
            if CHECK:
                say('would make', 'role ' + name)
                continue
            try:
                out[name] = await guild.create_role(
                    name=name, colour=discord.Colour(colour), hoist=hoist,
                    mentionable=True, permissions=perms, reason='Thornswood plan change')
                made.add(name)
                say('role', name)
            except discord.HTTPException as e:
                failed.append('role %s was not made (%s)' % (name, refused(e)))
            continue
        if o == w:
            continue
        if r is None:
            say('left', 'role %s is not on the server; it was at the last run, so '
                'it was taken off by hand, and stays off' % name)
            continue
        await keep_role(r,
                        hoist if o.get('hoist') != w['hoist'] else bool(getattr(r, 'hoist', hoist)),
                        perms if o.get('permissions') != w['permissions'] else r.permissions)
    if old['everyone'] != new['everyone']:
        await keep_everyone(guild)
    if old['role_order'] != new['role_order'] or made:
        me = getattr(guild, 'me', None)
        top = getattr(me, 'top_role', None)
        live = [r for r in sorted(set(guild.roles) | set(out.values()), key=rank, reverse=True)
                if r is not guild.default_role and r.name != '@everyone'
                and (top is None or (r is not top and rank(r) < rank(top)))]
        # A role made this run is at the bottom; _merged puts it under the
        # plan role above it, and moves nothing the plan did not.
        want = _merged([r for r in live if r.name not in made] + [out[n] for n in made if n in out],
                       [n for n in old['role_order'] if n not in made],
                       new['role_order'], lambda r: r.name)
        if [r.id for r in want] != [r.id for r in live]:
            room = (top.position - 1) if top is not None else len(want)
            at = role_positions(want, room)
            what = 'the roles the plan moved or made into its order'
            if at is None:
                failed.append('the roles were not put in order: %d roles do not fit '
                              'in the %d positions under the bot' % (len(want), room))
            elif CHECK:
                say('would move', what)
            else:
                try:
                    await guild.edit_role_positions(positions=at, reason='Thornswood plan change')
                    say('moved', what)
                except discord.HTTPException as e:
                    failed.append('%s were not moved (%s)' % (what, refused(e)))
    if CLANKER in made:
        await give_bots_clanker(guild, out.get(CLANKER))
    return out


async def change_places(guild, old, new, roles, found):
    """The categories and channels the plan changed. A place new to the plan
       is made, or found under its old name and moved, with everything its
       mode gives; a place the plan changed gets only what changed; a place
       it did not change is not asked anything."""
    oldp, newp = old['places'], new['places']
    for catname, specs in PLAN:
        cat = None
        if catname:
            o, w = oldp.get(catname), newp[catname]
            cat = discord.utils.get(guild.categories, name=catname)
            if o is None:
                if cat is None:
                    cat = await rename_category(guild, catname)
                if cat is None and CHECK:
                    say('would make', 'category ' + catname)
                    continue
                if cat is None:
                    try:
                        cat = await guild.create_category(
                            catname, overwrites=category_overwrites(guild, catname, roles),
                            reason='Thornswood plan change')
                        made.append(catname)
                        say('category', catname)
                    except discord.HTTPException as e:
                        failed.append('category %s was not made (%s)' % (catname, refused(e)))
                        continue
                else:
                    await keep_overwrites(cat, category_overwrites(guild, catname, roles),
                                          'category ' + catname)
            elif cat is None:
                say('left', 'category %s is not on the server; it was at the last run, '
                    'so it was taken off by hand, and stays off with its channels' % catname)
                continue
            else:
                await change_overwrites(cat, o['overwrites'], w['overwrites'],
                                        'category ' + catname, roles)
        for spec in renames_first(catname, specs):
            key = place_key(catname, spec)
            o, was = record_of(catname, spec, oldp, newp)
            w = newp[key]
            want = _place_name(key)
            if o is None:
                await ensure_channel(guild, cat, spec, roles, found)
                continue
            ch = None
            for c in guild.channels:
                if c.name == want and getattr(c, 'category', None) == cat:
                    ch = c
                    break
            if ch is None and was is not None:
                # Renamed by the plan since the record: found under its old
                # name and renamed, so its id, history and posts go with it.
                ch = await bring_back(guild, cat, spec, want)
                if ch is False:
                    continue
            if ch is None:
                if spec.get('make', True) and o.get('make', True):
                    say('left', '#%s is not in %s; it was at the last run, so it was '
                        'taken off by hand, and stays off' % (want, catname or 'no category'))
                continue
            if spec.get('key'):
                found[spec['key']] = ch
            if o == w:
                continue
            if o.get('topic') != w['topic']:
                topic = topic_text(guild, spec) or ''
                if (getattr(ch, 'topic', None) or '') != topic:
                    if CHECK:
                        say('would change', '#%s gets the plan\'s topic' % want)
                    else:
                        try:
                            await ch.edit(topic=topic, reason='Thornswood plan change')
                            say('topic', '#' + want)
                        except discord.HTTPException as e:
                            failed.append('#%s kept its old topic (%s)' % (want, refused(e)))
            await change_overwrites(ch, o['overwrites'], w['overwrites'], '#' + want, roles)
            if o.get('kind') != w['kind']:
                if (w['kind'] == 'announce' and isinstance(ch, discord.TextChannel)
                        and ch.type is not discord.ChannelType.news):
                    if CHECK:
                        say('would change', '#%s becomes an announcement channel' % want)
                    else:
                        try:
                            await ch.edit(type=discord.ChannelType.news)
                            say('changed', '#%s is an announcement channel' % want)
                        except discord.HTTPException as e:
                            failed.append('#%s could not become an announcement channel (%s)'
                                          % (want, refused(e)))
                else:
                    say('note', '#%s is a %s in the plan now. Discord cannot turn one '
                        'kind of channel into another, so it is left as it is'
                        % (want, w['kind']))


async def gone_from_plan(guild, old, new):
    """The categories and channels the plan dropped since the record, which
       -Prune deletes when nothing is open in them; nothing else is ever
       deleted, so a channel made by hand is never touched."""
    gone = sorted(set(old['places']) - set(new['places']))
    if not gone:
        return
    busy = await open_threads(guild) if PRUNE else None
    for key in gone:
        kind = old['places'][key].get('kind')
        if kind == 'category':
            continue
        catname, name = key.split('/', 1)
        cat = discord.utils.get(guild.categories, name=catname) if catname else None
        ch = next((c for c in guild.channels
                   if not isinstance(c, discord.CategoryChannel) and c.name == name
                   and getattr(cat, 'id', None) == getattr(getattr(c, 'category', None), 'id', None)), None)
        if ch is None:
            continue
        if not PRUNE:
            say('note', '#%s in %s left the plan. -Prune deletes it' % (name, catname or 'no category'))
            continue
        why = await why_kept(ch, busy)
        if why:
            say('left', '#%s: %s' % (name, why))
        elif CHECK:
            say('would remove', '#' + name)
        else:
            try:
                await ch.delete(reason='Thornswood plan change, no longer in the plan')
                say('removed', '#' + name)
            except discord.HTTPException as e:
                failed.append('could not remove #%s (%s)' % (name, refused(e)))


def gated_now(old, new):
    """The text channels whose @everyone overwrite the plan changes this
       run, or that are new to it: the only ones the run takes off
       Discord's Onboarding and Welcome Screen lists, which Discord holds
       open to everybody."""
    out = set()
    for key, w in new['places'].items():
        if w['kind'] in ('category', 'voice'):
            continue
        o = old['places'].get(key)
        if o is None or o['overwrites'].get(EVERYONE) != w['overwrites'].get(EVERYONE):
            out.add(_place_name(key))
    return out


def hand_edits(guild, old, new, roles):
    """Where the live server differs from the plan in a part the plan did not
       change, in words: the hand edits this run kept. Asks Discord nothing."""
    out = []
    for name, _, hoist, perms in ROLES:
        r = roles.get(name)
        o = old['roles'].get(name)
        if r is None or o is None or o != new['roles'][name] or getattr(r, 'managed', False):
            continue
        if bool(getattr(r, 'hoist', hoist)) != bool(hoist):
            out.append('role %s %s in its own member-list group; the plan has it %s'
                       % (name, 'shows' if r.hoist else 'does not show',
                          'there' if hoist else 'not'))
        if name not in NOT_MADE and r.permissions.value != perms.value:
            extra, missing = perm_diff(r.permissions, perms)
            out.append('role %s: %s' % (name, '; '.join(
                ([('holds ' + ', '.join(extra))] if extra else []) +
                ([('is without ' + ', '.join(missing))] if missing else []))))
    for catname, specs in PLAN:
        cat = discord.utils.get(guild.categories, name=catname) if catname else None
        if catname and cat is None:
            continue
        if cat is not None and old['places'].get(catname) == new['places'][catname]:
            want = category_overwrites(guild, catname, roles)
            for d in overwrite_diff(guild, cat.overwrites, with_members(cat.overwrites, want)):
                out.append('category %s, %s' % (catname, d))
        for spec in specs:
            key = place_key(catname, spec)
            if old['places'].get(key) != new['places'][key]:
                continue
            want = _place_name(key)
            ch = next((c for c in guild.channels if c.name == want
                       and getattr(c, 'category', None) == cat), None)
            if ch is None:
                continue
            plan = with_members(ch.overwrites, spec_overwrites(guild, spec, roles))
            for d in overwrite_diff(guild, ch.overwrites, plan):
                out.append('#%s, %s' % (want, d))
            topic = topic_text(guild, spec) or ''
            if spec['kind'] != 'voice' and topic and (getattr(ch, 'topic', None) or '') != topic:
                out.append('#%s has its own topic' % want)
    moved = order_wanted(guild)
    if moved:
        out.append('%d categories and channels sit in an order of their own' % len(moved))
    return out


async def apply_changes(guild):
    """A run: the plan's changes since the record, and nothing else."""
    old = OLD
    new = plan_state()
    print('\n  Applying the plan\'s changes to %s\n' % guild.name)
    print('  The record is of %s, %s'
          % (('commit ' + old['commit'][:12]) if old.get('commit') else 'an earlier plan',
             old.get('applied') or 'at a time it does not say'))
    changes = plan_changes(old, new)
    if not changes:
        print('  The plan has not changed since then. The forum index is still checked.\n')
    else:
        print('  What the plan changed since then:')
        for c in changes:
            print('    ' + c)
        print('')
        found = {}
        roles = await change_roles(guild, old, new)
        gating = gated_now(old, new)
        if gating:
            await keep_onboarding_channels(guild, only=gating)
            await keep_welcome_screen(guild, only=gating)
            await tell_server_guide(guild, only=gating)
        if old['server'].get('onboarding') != new['server']['onboarding']:
            await keep_onboarding_off(guild)
        await change_places(guild, old, new, roles, found)
        moves = order_changes(guild, old, new)
        if moves:
            what = '%d categories and channels, only those the plan moved or made' % len(moves)
            if CHECK:
                say('would move', what)
            else:
                try:
                    await set_positions(guild, moves)
                    say('moved', what)
                except discord.HTTPException as e:
                    failed.append('the order was not set (%s)' % refused(e))
        await gone_from_plan(guild, old, new)
        posts = [k for k in new['posts'] if old['posts'].get(k) != new['posts'][k]]
        if posts:
            look_up(guild, found)
            for key in posts:
                ch = found.get(key) or plan_channel(guild, key)
                if ch is None:
                    say('left', 'the post %s has no channel on the server to go in' % key)
                elif CHECK:
                    say('would write', '#%s and its changelog' % ch.name)
                else:
                    thread = await keep_changelog(ch, key)
                    await post(ch, doc_with_footer(key, thread), found)
        s_old, s_new = old['server'], new['server']
        if (s_old.get('join_message') != s_new['join_message']
                or s_old.get('afk') != s_new['afk']):
            look_up(guild, found)
            await apply_welcome_and_afk(guild, found)
        if s_old.get('notices') != s_new['notices']:
            await apply_notice_channels(guild)
    # An index lists the live posts of its forum, which no record holds, so
    # it is looked at and kept on every run (#7535, #9736).
    for ch, title in planned_indexes(guild):
        await write_index(ch, title, write=True)
    kept_by_hand = hand_edits(guild, old, new, dict((r.name, r) for r in guild.roles))
    if kept_by_hand:
        print('\n  Left as they were set by hand (the plan did not change these, and has')
        print('  them otherwise; write one into the plan to keep it there):')
        for k in kept_by_hand:
            print('    ' + k)
    if failed:
        print('\n  did not manage:')
        for f in failed:
            print('    ' + f)
        print('\n  The record was not moved on, so the next run asks for these again.')
    elif CHECK:
        print('\n  -Check: nothing was changed, and the record was not moved on.')
    elif changes:
        write_record(RECORD, new)
        # Only a successful application of changed posts on the default
        # server counts. A dry run or recording the plan is not a deploy.
        if not GUILD and re.fullmatch('[0-9a-f]{40}', COMMIT):
            import datetime
            receipt = os.path.join(os.path.dirname(RECORD), 'applied-plan.json')
            with open(receipt + '.new', 'w', encoding='utf-8') as out:
                json.dump({'commit': COMMIT, 'deployedUtc': datetime.datetime.now(
                    datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}, out)
            os.replace(receipt + '.new', receipt)
        print('\n  The record now holds this plan.')
    print('')


# ------------------------------------------------------- the audit log --
# What changed by hand, and what a run changed, as Discord's own audit log
# says it (#6961): who, when, what it was and what it became. The audit says
# it so a hand edit can be read back into the plan, and so what a run undid
# can be put back.
AUDIT_LOG_DAYS = 7
_LOGGED = ('channel_create', 'channel_update', 'channel_delete',
           'overwrite_create', 'overwrite_update', 'overwrite_delete',
           'role_create', 'role_update', 'role_delete')


def _value_words(v):
    if isinstance(v, discord.Permissions):
        return ', '.join(perm_names(v)) or 'nothing'
    if isinstance(v, discord.Colour):
        return str(v)
    name = getattr(v, 'name', None)
    if name is not None and not isinstance(v, (str, int, bool)):
        return str(name)
    s = str(v)
    return s if len(s) <= 80 else s[:77] + '...'


def change_words(before, after):
    """One audit log entry's changes, attribute by attribute."""
    out = []
    b = dict(iter(before)) if before is not None else {}
    a = dict(iter(after)) if after is not None else {}
    for k in sorted(set(a) | set(b)):
        bv, av = b.get(k), a.get(k)
        if isinstance(bv, discord.Permissions) or isinstance(av, discord.Permissions):
            bs = set(perm_names(bv)) if bv is not None else set()
            as_ = set(perm_names(av)) if av is not None else set()
            parts = []
            if as_ - bs:
                parts.append('+' + ', +'.join(sorted(as_ - bs)))
            if bs - as_:
                parts.append('-' + ', -'.join(sorted(bs - as_)))
            if parts:
                out.append('%s %s' % (k, ' '.join(parts)))
            continue
        if bv == av:
            continue
        out.append('%s %s -> %s' % (k, _value_words(bv), _value_words(av)))
    return '; '.join(out)


async def audit_log_lines(guild, days=AUDIT_LOG_DAYS):
    import datetime
    after = discord.utils.utcnow() - datetime.timedelta(days=days)
    actions = set(getattr(discord.AuditLogAction, n) for n in _LOGGED)
    out = []
    async for e in guild.audit_logs(limit=None, after=after, oldest_first=True):
        if e.action not in actions:
            continue
        who = getattr(e.user, 'name', None) or str(getattr(e, 'user_id', '?'))
        if getattr(e.user, 'bot', False):
            who += ' (bot)'
        target = getattr(e.target, 'name', None) or str(getattr(e.target, 'id', '?'))
        if e.action.name.startswith('channel') or e.action.name.startswith('overwrite'):
            target = '#' + target
        extra = getattr(e, 'extra', None)
        if e.action.name.startswith('overwrite') and extra is not None:
            target += ', ' + (getattr(extra, 'name', None) or 'member %s' % getattr(extra, 'id', '?'))
        words = change_words(e.changes.before, e.changes.after)
        out.append('%s  %s  %s  %s%s%s' % (
            e.created_at.strftime('%Y-%m-%d %H:%M UTC'), who, e.action.name.replace('_', ' '),
            target, (': ' + words) if words else '',
            ('  (' + e.reason + ')') if getattr(e, 'reason', None) else ''))
    return out


# Discord keeps its audit log for 45 days.
THREAD_LOG_DAYS = 45


async def thread_delete_lines(guild, days=THREAD_LOG_DAYS):
    """One line per thread (a forum post included) deleted in the last days,
       oldest first: when, who, the thread's name and the channel it was in,
       as the audit log's before values say them."""
    import datetime
    after = discord.utils.utcnow() - datetime.timedelta(days=days)
    chans = dict((c.id, c.name) for c in guild.channels)
    out = []
    async for e in guild.audit_logs(limit=None, after=after, oldest_first=True,
                                    action=discord.AuditLogAction.thread_delete):
        who = getattr(e.user, 'name', None) or str(getattr(e, 'user_id', '?'))
        if getattr(e.user, 'bot', False):
            who += ' (bot)'
        before = e.changes.before
        name = getattr(before, 'name', None) or getattr(e.target, 'name', None) \
            or str(getattr(e.target, 'id', '?'))
        parent = getattr(before, 'parent_id', None) or getattr(e.target, 'parent_id', None)
        where = ('in #' + chans.get(int(parent), str(parent))) if parent else ''
        out.append('%s  %s  deleted "%s" %s%s' % (
            e.created_at.strftime('%Y-%m-%d %H:%M UTC'), who, name, where,
            ('  (' + e.reason + ')') if getattr(e, 'reason', None) else ''))
    return out


@client.event
async def on_ready():
    global completed
    try:
        guild = None
        if GUILD:
            guild = client.get_guild(int(GUILD))
        elif len(client.guilds) == 1:
            guild = client.guilds[0]
        if guild is None:
            print('\nThe bot is in more than one server. Say which:')
            for g in client.guilds:
                print('  %-40s %s' % (g.name, g.id))
            print('\n  $env:DISCORD_GUILD = "<that number>"')
            return

        if AUDIT:
            await audit(guild)
            completed = True
            return

        if GIVE:
            await give(guild)
            completed = True
            return

        if PICTURES:
            await put_pictures(guild, client.user)
            completed = True
            return

        if not (WHOLE or ROLES_ONLY or ONLY):
            # The plan's changes since the record, and nothing else (#6961).
            await apply_changes(guild)
            completed = True
            return

        print('\n  Building the whole plan into %s\n' % guild.name)

        roles = await ensure_roles(guild)

        if ROLES_ONLY:
            # Nothing below this line runs: no category, no channel, no
            # post, no webhook, no guild setting. ensure_roles has already
            # made anything missing and put every role in its place, and
            # the tally below says which of those it did.
            say('roles only', 'nothing else was touched')
            print('')
            print('  made %d, already there %d' % (len(made), len(kept)))
            completed = True
            return

        found = {}
        posts = []
        indexes = []

        # Before any channel is gated, or Discord refuses the gate (see
        # ONBOARDING_WHY). Under ONLY no server setting changes, so it is
        # only said there.
        if not ONLY:
            await keep_onboarding_off(guild)
            await keep_onboarding_channels(guild)
            await keep_welcome_screen(guild)
            await tell_server_guide(guild)
        elif await onboarding_on(guild) is True:
            say('note', "Discord's Onboarding is on, and a whole build switches it off")

        for catname, specs in plan_for(ONLY):
            cat = None
            if catname:
                cat_ow = category_overwrites(guild, catname, roles)
                cat = discord.utils.get(guild.categories, name=catname)
                if cat is None:
                    cat = await rename_category(guild, catname)
                if cat is None and ONLY and catname not in ONLY:
                    # Under ONLY a category is made only when it is named
                    # itself, never for a channel named inside it.
                    say('note', 'there is no ' + catname + ' category, and '
                        'only ' + catname + ' itself would make it')
                    continue
                if cat is None and CHECK:
                    # -Check makes nothing, a category included (#2519: the
                    # -Check of 22 Oct, 3:59 AM, made Gamemasters).
                    say('would make', 'category ' + catname)
                    # A channel with a was line is moved into the new
                    # category, not made: the -Check of 22 Oct said "would
                    # make" for the sixteen faction chats the build then
                    # moved with their history (#3317).
                    planned = types.SimpleNamespace(name=catname)
                    for spec in specs:
                        want = (spec['name'] if spec['kind'] == 'voice' else
                                spec['name'].lower().replace(' ', '-'))
                        if await bring_back(guild, planned, spec, want) is False:
                            continue
                        if spec.get('make', True):
                            say('would make', ('voice ' if spec['kind'] == 'voice' else '#') + want)
                    continue
                if cat is None:
                    cat = await guild.create_category(
                        catname, overwrites=cat_ow, reason='Thornswood setup')
                    made.append(catname)
                    say('category', catname)
                else:
                    kept.append(catname)
                    if not ONLY or catname in ONLY:
                        await keep_overwrites(cat, cat_ow, 'category ' + catname)
            done = []
            for spec in specs:
                ch = await ensure_channel(guild, cat, spec, roles, found)
                done.append(ch)
                if spec.get('post'):
                    posts.append((ch, spec['key']))
                if spec.get('index'):
                    indexes.append((ch, spec['index']))
            # A channel somebody made by hand inside one of these categories
            # is shut to @everyone like the gate around it, and the bot only
            # saw it because of Administrator. The staff #news the site
            # watcher speaks in is one: bot.py says it sits in Staff, and the
            # plan does not name it. keep_bot only writes where @everyone is
            # shut out, so this keeps what the bot can see today and widens
            # nothing, and a channel open to everybody is left alone.
            if cat is not None and (not ONLY or catname in ONLY):
                for ch in list(getattr(cat, 'channels', None) or []):
                    if ch not in done:
                        await keep_bot(ch)

        if ONLY:
            # Nothing past the parts named: no prune list, no webhook, no
            # server setting, and no post but the named channels' own, and
            # those only under -Posts (#3656).
            if posts:
                print('')
                look_up(guild, found)
                await write_posts(posts, found)
            for ch, title in indexes:
                await write_index(ch, title)
            say('only', ', '.join(ONLY) + '. Nothing else was touched')
            print('\n  made %d, already there %d' % (len(made), len(kept)))
            if failed:
                print('\n  did not manage:')
                for f in failed:
                    print('    ' + f)
            print('')
            completed = True
            return

        await keep_order(guild)

        # ------------------------------------------------------- pruning --
        # Only inside the categories this script manages, and only names it
        # knows it does not want. Anything anybody added themselves survives.
        # By category and name (#3317): by name alone, a second #game-rules
        # left in In Character when the plan's moved to Roleplay Guide was
        # taken for the plan's and never listed.
        mine = set()
        for catname, specs in PLAN:
            for spec in specs:
                mine.add((catname, spec['name'].lower().replace(' ', '-')
                          if spec['kind'] != 'voice' else spec['name'].lower()))
        ours = set(c for c, _ in PLAN if c)

        extra = []
        for ch in list(guild.channels):
            if isinstance(ch, discord.CategoryChannel):
                continue
            cat = getattr(ch, 'category', None)
            name = ch.name.lower()
            if name in KEEP:
                continue
            retired = name in [r.lower().replace(' ', '-') for r in RETIRED] \
                      or ch.name in RETIRED
            inside = cat is not None and cat.name in ours
            if retired or (inside and (cat.name, name) not in mine):
                extra.append(ch)

        if extra:
            print('')
            if PRUNE:
                busy = await open_threads(guild)
                for ch in extra:
                    why = await why_kept(ch, busy)
                    if why and busy is None:
                        failed.append('#%s was not removed: %s' % (ch.name, why))
                        continue
                    if why:
                        say('left', '#%s: %s; it goes once they are closed' % (ch.name, why))
                        continue
                    if CHECK:
                        say('would remove', '#' + ch.name)
                        continue
                    try:
                        await ch.delete(reason='Thornswood setup, no longer in the plan')
                        say('removed', '#' + ch.name)
                    except Exception:
                        failed.append('could not remove #' + ch.name)
            else:
                say('note', 'these are not in the plan any more:')
                for ch in extra:
                    print('             #' + ch.name)
                print('             -Prune is what deletes them, and a channel')
                print('             somebody is using belongs in the plan')
                print('             instead. Ask in #staff-updates first.')

        # A category the plan emptied (RETIRED_CATEGORIES), once nothing is
        # left in it. One that still holds a channel is said and left, so
        # nothing in it goes with it.
        for name in RETIRED_CATEGORIES:
            cat = discord.utils.get(guild.categories, name=name)
            if cat is None:
                continue
            inside = [c for c in guild.channels
                      if getattr(c, 'category', None) == cat]
            if inside:
                say('note', 'category %s is retired and still holds %s; '
                    'it goes once it is empty' % (name, ', '.join('#' + c.name for c in inside)))
            elif not PRUNE:
                say('note', 'category %s is empty and retired. -Prune removes it' % name)
            elif CHECK:
                say('would remove', 'category ' + name)
            else:
                try:
                    await cat.delete(reason='Thornswood setup, retired by the plan')
                    say('removed', 'category ' + name)
                except discord.HTTPException as e:
                    failed.append('could not remove category %s (%s)' % (name, refused(e)))

        print('')
        await write_posts(posts, found)
        for ch, title in indexes:
            await write_index(ch, title)

        # A webhook in news, so a release can announce itself without the bot
        # having to be running.
        news = found.get('NEWS')
        if news is not None:
            try:
                hooks = await news.webhooks()
                hook = discord.utils.get(hooks, name='Thornswood')
                if CHECK:
                    # Neither made nor written down: -Check changes nothing,
                    # a file beside the code included (#2519).
                    if hook is None:
                        say('would make', 'the news webhook in #' + news.name)
                    else:
                        say('left alone', 'the news webhook in #' + news.name)
                else:
                    if hook is None:
                        hook = await news.create_webhook(name='Thornswood')
                        say('webhook', 'made one in #' + news.name)
                    with open(WEBHOOK_OUT, 'w', encoding='utf-8') as f:
                        f.write(hook.url)
                    say('webhook', 'saved to ' + os.path.basename(WEBHOOK_OUT))
            except discord.Forbidden:
                failed.append('the news webhook (no permission)')

        await apply_welcome_and_afk(guild, found)
        await apply_notice_channels(guild)

        print('\n  made %d, already there %d' % (len(made), len(kept)))
        if failed:
            print('\n  did not manage:')
            for f in failed:
                print('    ' + f)
        print('')
        feats = set(getattr(guild, 'features', []) or [])
        if 'COMMUNITY' not in feats:
            print('  Server Settings, Enable Community, then run this again.')
            print('  Until then the forums are text channels and #news cannot')
            print('  be an announcement channel.')
        else:
            if guild.rules_channel is None:
                print('  Community then Safety Setup: point the rules screen')
                print('  at #rules. Nothing makes people accept them until you do.')
            if not PRUNE:
                print('  Nothing was deleted. -Prune is what deletes, and it')
                print('  goes through #staff-updates before anybody runs it.')
        print('')
        completed = True
    except Exception as e:
        print('\n  stopped: %r' % (e,))
    finally:
        await client.close()


if __name__ == '__main__' and '--layout' in sys.argv:
    with open(LAYOUT_FILE, 'w', encoding='utf-8', newline='\n') as f:
        f.write(layout())
    print('wrote ' + os.path.normpath(LAYOUT_FILE))
    sys.exit(0)

if __name__ == '__main__':
    _bad = check_docs()
    if _bad and not AUDIT:
        sys.exit('A doc has words with no change line, or a line a public post '
                 'never says, so nothing was asked of Discord (#3317, #3656):\n  '
                 + '\n  '.join(_bad))
    try:
        plan_for(ONLY)
    except ValueError as e:
        sys.exit('DISCORD_ONLY: ' + str(e) + '. Nothing was asked of Discord.')
    if RECORD_NOW:
        # The record starts here, and Discord is asked nothing (#6961).
        if not RECORD:
            sys.exit('-Record needs DISCORD_RECORD, the path of the record. Nothing was written.')
        if os.path.exists(RECORD):
            sys.exit('There is a record at %s already. A run applies the plan\'s changes '
                     'since it; writing this plan over it would skip them. Nothing was '
                     'written.' % RECORD)
        if CHECK:
            print('  -Check: would write this plan as the record at %s' % RECORD)
            sys.exit(0)
        write_record(RECORD, plan_state())
        print('  The record at %s now holds this plan%s. Discord was asked nothing.'
              % (RECORD, (', commit ' + COMMIT) if COMMIT else ''))
        sys.exit(0)
    if not (AUDIT or GIVE or PICTURES or WHOLE or ROLES_ONLY or ONLY):
        if not RECORD:
            sys.exit('No record. A run applies only what the plan changed since the '
                     'record of the last run, so it needs DISCORD_RECORD, the path of '
                     'that record (Apply-Discord.ps1 -OnBox hands in the box\'s). '
                     'Nothing was asked of Discord.')
        try:
            OLD = read_record(RECORD)
        except (OSError, ValueError) as e:
            sys.exit('The record could not be read (%s). Nothing was asked of Discord.' % e)
        if OLD is None:
            sys.exit('There is no record at %s of what was last applied, so there is no '
                     'telling what the plan changed. When -Audit says the live server is '
                     'this plan, -Record writes it as the record. Nothing was asked of '
                     'Discord.' % RECORD)
    _bad = ['%s=%s' % g for g in GIVE if g[0] not in STAFF or not g[1]]
    if _bad:
        sys.exit('DISCORD_GIVE takes "staff rank=member" pairs, and these are not: ' +
                 ', '.join(_bad) + '. The staff ranks are ' + ', '.join(STAFF) +
                 '. Nothing was asked of Discord.')
    if not TOKEN:
        sys.exit('No token. Set DISCORD_TOKEN first, or run Apply-Discord.ps1.')
    # Discord dispatches on_ready separately. A clean client shutdown is not
    # proof that the requested operation finished or that all its steps worked.
    completed = False
    try:
        client.run(TOKEN, log_handler=None)
        if not completed:
            print('The Discord operation did not finish.', file=sys.stderr)
            sys.exit(1)
        if failed:
            sys.exit(1)
    except discord.LoginFailure:
        sys.exit('Discord refused that token.')
    except discord.PrivilegedIntentsRequired:
        sys.exit('Discord refused the intents. Under Bot in the developer '
                 'portal, "Server Members Intent" must be ON. Check the token '
                 'belongs to that same application.')
