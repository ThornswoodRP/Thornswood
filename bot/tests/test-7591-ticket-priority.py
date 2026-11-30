"""
test-7591-ticket-priority.py

    python bot\\tests\\test-7591-ticket-priority.py

Issue #7591. The Patreon page promises priority on support tickets for Talos
Worshiper and up (Patrick, 29 Nov), and the bot's tickets did not look at
Patreon roles at all.

The real bot module is imported and the real TicketModal.on_submit is run
with small fakes for the guild, its channel and thread and the interaction,
as test-ticket.py runs it, and the push to the site is held off. Checked:

  A  ticket_priority says yes for an I need help or Report ticket from
     Talos Worshiper or Thalmor Boot-Licker, and no for
     Milk Drinker, for nobody's tier, and for an application;
  B  such a ticket's thread name starts "Priority: " and its first line
     says it is a priority ticket, still pinging the staff roles;
  C  the same ticket from somebody with no tier is as it always was;
  D  the tiers named are the tiers bot/Apply-Discord.py makes.

Read only. Never connects to anything.
"""
import os
import sys
# bot\, the folder above: the bot's tests sit in bot\tests (#5341), and
# _pyguard and the bot are found from there.
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import asyncio
import re

# bot.py refuses to load without one, and never uses it unless client.run is
# called, which nothing here does.
os.environ.setdefault('DISCORD_TOKEN', 'not-a-real-token')

import harness_bot  # noqa: E402

bot = harness_bot.whole()
PASS = []
FAIL = []


def yes(what, cond):
    (PASS if cond else FAIL).append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what)


class Role(object):
    def __init__(self, name, members=()):
        self.name = name
        self.mention = '<@&%s>' % name
        self.members = list(members)


class Member(object):
    def __init__(self, mid, name, roles=()):
        self.id = mid
        self.name = name
        self.display_name = name.capitalize()
        self.mention = '<@%d>' % mid
        self.bot = False
        self.roles = [Role(r) for r in roles]

    def __str__(self):
        return self.name

    async def send(self, text):
        pass


class Answer(object):
    def __init__(self, value):
        self.value = value


class Perms(object):
    view_channel = True
    send_messages = True
    create_private_threads = True
    send_messages_in_threads = True
    manage_threads = False


class Thread(object):
    id = 900
    mention = '<#900>'

    def __init__(self, name):
        self.name = name
        self.sent = []

    async def add_user(self, m):
        pass

    async def send(self, text, view=None, **kw):
        self.sent.append(text)


class Channel(object):
    def __init__(self, name):
        self.name = name
        self.thread = None

    def permissions_for(self, _me):
        return Perms()

    async def create_thread(self, **kw):
        self.thread = Thread(kw.get('name'))
        return self.thread

    async def send(self, text, **kw):
        pass


class NoManage(object):
    manage_channels = False


class Guild(object):
    def __init__(self, channels, roles):
        self.id = 7
        self.text_channels = channels
        self.voice_channels = []
        self.default_role = Role('@everyone')
        self.roles = [self.default_role] + roles
        self.me = Member(1, 'thornswood')
        self.me.bot = True
        self.me.guild_permissions = NoManage()

    def get_thread(self, tid):
        for ch in self.text_channels:
            if ch.thread is not None and ch.thread.id == tid:
                return ch.thread
        return None


class Response(object):
    async def defer(self, ephemeral=False, thinking=False):
        pass


class Followup(object):
    async def send(self, text, ephemeral=False):
        pass


class Interaction(object):
    def __init__(self, guild, user):
        self.guild = guild
        self.user = user
        self.channel = guild.text_channels[0]
        self.response = Response()
        self.followup = Followup()


def ticket(kind, label, roles):
    """One ticket of this kind from somebody with these roles: its thread."""
    bot._last_ticket.clear()
    if os.path.exists(bot.OPEN_TICKETS):
        os.remove(bot.OPEN_TICKETS)
    staff = Member(3, 'moderator', ['Moderator'])
    who = Member(42, 'ada', roles)
    ch = Channel(bot.TICKETS[0])
    guild = Guild([ch], [Role('Moderator', [staff])])
    keep = (bot.push, bot.log)
    bot.push = lambda *a, **k: None
    bot.log = lambda *a: None
    try:
        modal = bot.TicketModal(kind, label)
        modal.fields = [Answer('it will not connect') for _ in bot.QUESTIONS[kind]]
        asyncio.run(modal.on_submit(Interaction(guild, who)))
    finally:
        (bot.push, bot.log) = keep
    return ch.thread


print('A. who is a priority ticket:')
P = bot.ticket_priority
yes('A1 Talos Worshiper asking for help', P('help', Member(1, 'a', ['Talos Worshiper'])))
yes('A2 Thalmor Boot-Licker reporting somebody', P('report', Member(1, 'a', ['Playtester', 'Thalmor Boot-Licker'])))
yes('A3 Sweetroll Thief asking for help', P('help', Member(1, 'a', ['Sweetroll Thief'])))
yes('A4 not Milk Drinker', not P('help', Member(1, 'a', ['Milk Drinker'])))
yes('A5 not somebody with no tier', not P('help', Member(1, 'a', ['Playtester'])))
yes('A6 not an application, tier or not', not P('playtest', Member(1, 'a', ['Thalmor Boot-Licker'])) and
    not P('jarl', Member(1, 'a', ['Talos Worshiper'])))
yes('A7 not somebody whose roles cannot be read', not P('help', object()))

print('B. a priority ticket:')
# The OPEN_TICKETS file, pointed at a temporary folder so the bot's own is never touched.
import tempfile  # noqa: E402
tmp = tempfile.mkdtemp(prefix='thornswood-7591-')
bot.OPEN_TICKETS = os.path.join(tmp, 'open-tickets.json')
t = ticket('help', 'I need help', ['Playtester', 'Talos Worshiper'])
yes('B1 the thread opened', t is not None)
if t is not None:
    yes('B2 its name starts "Priority: " (' + str(t.name) + ')', str(t.name).startswith('Priority: I need help, Ada'))
    first = t.sent[0] if t.sent else ''
    yes('B3 its first line says it is a priority ticket', first.startswith('**Priority ticket:** a Patreon supporter, so it goes first.'))
    yes('B4 and still pings the person and the staff roles', '<@42> opened this.' in first and '<@&Moderator>' in first)

print('C. the same ticket with no tier:')
t = ticket('help', 'I need help', ['Playtester'])
if t is not None:
    yes('C1 its name is as it always was (' + str(t.name) + ')', t.name == 'I need help, Ada')
    yes('C2 and its first line too', (t.sent[0] if t.sent else '').startswith('<@42> opened this.'))
else:
    yes('C1 the thread opened', False)

print('D. the tiers are the ones Apply-Discord.py makes:')
with open(os.path.join(HERE, 'Apply-Discord.py'), encoding='utf-8') as f:
    apply_src = f.read()
made = set(re.findall(r"ROLES\.append\(\('([^']+)',", apply_src))
for name in bot.TICKET_PRIORITY_ROLES:
    yes('D1 ' + name + ' is a role Apply-Discord.py makes', name in made)

print('')
print('%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
