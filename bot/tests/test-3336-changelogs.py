"""
test-3336-changelogs.py

Issue #3336. On 23 Oct Patrick found the Discord changelogs gone: "every
Rules, Lore, Information and Documentation post in Discord is supposed to
have its changelog". The cause was post(): it deleted every message of the
bot's in the channel, and the "started a thread" line keep_changelog's
create_thread leaves is the bot's too, so every -Posts run after the first
took the only way into the Changelog thread out of the channel.

What this checks, with Apply-Discord.py imported for real under another name
and each channel and thread a stand-in that records what was asked of it:
  1. post() edits the bot's words where they stand and leaves everybody
     else's messages; it keeps the "started a thread" line while the words
     do not link the thread;
  2. keep_changelog makes the thread once (locked, a week before Discord
     archives it), finds it again open or archived, adds only missing lines,
     and hands it back; the post then ends on a link to it;
  3. -Posts makes the thread before it writes the post, so the first post
     already links it;
  4. the audit's changelog_drift says nothing for a doc in order, and says
     each of: no thread, missing lines, a post that does not link it;
  5. every doc the build writes and is not a draft has change lines, so every
     one of them gets a changelog;
  6. the thread holds content.py's lines and no others (#3656: two lines went
     out saying "Patrick confirmed it (#3656)", and the thread kept every line
     it was ever sent, so rewording them in content.py changed nothing live):
     a line reworded there is taken down from where it differs and the rest
     posted again in order, a line taken out goes, an archived thread is
     opened before the deletes, other people's messages stay, and the audit
     says a thread with lines content.py no longer has;
  7. check_docs refuses a change line or live words with an issue number or
     a team member's name, and a channel name is not a number;
  8. a -Posts run changes only what changed (Patrick, 26 Nov 2026: "we dont
     need to rebuild the discord every fucking time we do a discord change",
     "post rewrites"): a post already right is asked nothing, a changed one is
     edited where it is and nothing is sent, a post that needs more messages
     sends only the extra and one that needs fewer takes the rest down; what
     the bot keeps there goes under the words: the "started a thread" line
     goes once the post links the thread, a panel of buttons above the words
     is sent again under them, and the Member reaction message is left for
     the bot's start to move and said; the audit says each of those;
  9. a line Discord adds to the thread under the bot's name (a pin notice)
     is not a change line: keep_changelog neither takes it down nor counts
     it, and the audit says nothing of it; a thread holding a line twice, or
     its lines out of order, is said by the audit (#4876).

Never connects to anything.
"""
import os
import sys
# bot\, the folder above: the bot's tests sit in bot\tests (#5341), and
# _pyguard and the bot are found from there.
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import asyncio
import importlib.util
import types

spec = importlib.util.spec_from_file_location('build_discord_3336', os.path.join(HERE, 'Apply-Discord.py'))
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)
discord = B.discord

passed = failed = 0


def yes(what, cond):
    global passed, failed
    if cond:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


BOT = 4242
B.client = types.SimpleNamespace(user=types.SimpleNamespace(id=BOT))
T = discord.MessageType


class Msg(object):
    def __init__(self, ch, author, content, kind=T.default, components=None):
        self.ch, self.author, self.content, self.type = ch, types.SimpleNamespace(id=author), content, kind
        self.pinned = False
        self.components = components or []

    async def edit(self, content=None, **kw):
        self.ch.log.append(('edit', content))
        self.content = content

    async def delete(self):
        self.ch.log.append(('delete', self.content))
        self.ch.msgs.remove(self)

    async def pin(self):
        self.pinned = True


class Thread(object):
    def __init__(self, tid, name, log):
        self.id, self.name, self.log, self.msgs = tid, name, log, []
        self.mention = '<#%d>' % tid
        self.locked = False
        self.archived = False

    async def history(self, limit=None, oldest_first=False):
        # Discord's order: newest first unless asked otherwise.
        for m in (list(self.msgs) if oldest_first else list(self.msgs)[::-1]):
            yield m

    async def send(self, text):
        self.log.append(('thread.send', text))
        self.msgs.append(Msg(self, BOT, text))

    async def edit(self, **kw):
        self.log.append(('thread.edit', kw))
        self.locked = kw.get('locked', self.locked)
        self.archived = kw.get('archived', self.archived)


class Channel(object):
    type = None

    def __init__(self, name):
        self.name, self.log, self.msgs = name, [], []
        self.threads, self.archived = [], []

    async def history(self, limit=None):
        messages = list(self.msgs)[::-1]
        for m in messages if limit is None else messages[:limit]:
            yield m

    async def pins(self, limit=None):
        for m in self.msgs:
            if m.pinned:
                yield m

    async def archived_threads(self, limit=100):
        # Discord's way: newest first, and discord.py stops at 100 unless
        # asked for more (#10867).
        for t in self.archived if limit is None else self.archived[:limit]:
            yield t

    async def send(self, text, view=None):
        self.log.append(('send', text) if view is None else ('send buttons', text))
        m = Msg(self, BOT, text, components=['buttons'] if view is not None else None)
        self.msgs.append(m)
        return m

    async def create_thread(self, name, type=None, auto_archive_duration=None, reason=None):
        self.log.append(('create_thread', name, auto_archive_duration))
        t = Thread(900 + len(self.threads), name, self.log)
        self.threads.append(t)
        self.msgs.append(Msg(self, BOT, name, T.thread_created))
        return t


def run(coro):
    return asyncio.run(coro)


# ---- 1. post() keeps the "started a thread" line
ch = Channel('rules')
ch.msgs = [Msg(ch, BOT, 'old rules'), Msg(ch, BOT, '', T.pins_add), Msg(ch, BOT, 'Changelog', T.thread_created),
           Msg(ch, 77, 'somebody else')]
B.failed = []
run(B.post(ch, 'new rules', {}))
kinds = [(m.type, m.content) for m in ch.msgs]
yes('post() edited the bot\'s words where they stand, and sent nothing',
    kinds[0] == (T.default, 'new rules') and (T.default, 'old rules') not in kinds
    and not [x for x in ch.log if x[0] in ('send', 'delete')])
yes('and left the "started a thread" line, as the words do not link the thread, and other people\'s messages',
    (T.thread_created, 'Changelog') in kinds and (T.default, 'somebody else') in kinds)
yes('doc_post_of_mine takes only the bot\'s words and pin lines',
    B.doc_post_of_mine(Msg(ch, BOT, 'x'), BOT) and B.doc_post_of_mine(Msg(ch, BOT, '', T.pins_add), BOT)
    and not B.doc_post_of_mine(Msg(ch, BOT, 'Changelog', T.thread_created), BOT) and not B.doc_post_of_mine(Msg(ch, 77, 'x'), BOT))

# ---- 2. keep_changelog
key = 'RULES'
ch = Channel('rules')
B.failed = []
t = run(B.keep_changelog(ch, key))
lines = B.change_lines(key)
yes('a missing thread is made once, with a week before Discord archives it, and locked',
    t is not None and ch.log[0] == ('create_thread', 'Changelog', 10080) and t.locked)
yes('every change line goes in, in order', [m.content for m in t.msgs] == lines)
again = run(B.keep_changelog(ch, key))
yes('a second run finds it and adds nothing', again is t and len([x for x in ch.log if x[0] == 'create_thread']) == 1 and len(t.msgs) == len(lines))
arch = Channel('rules')
old = Thread(5, 'Changelog', arch.log)
old.msgs = [Msg(old, BOT, lines[0])]
arch.archived = [old]
got = run(B.keep_changelog(arch, key))
yes('an archived thread is found, not made again, and gets only its missing lines',
    got is old and not [x for x in arch.log if x[0] == 'create_thread'] and [m.content for m in old.msgs] == lines)
deep = Channel('rules')
buried = Thread(6, 'Changelog', deep.log)
buried.msgs = [Msg(buried, BOT, line) for line in lines]
deep.archived = [Thread(1000 + i, 'Question %d' % i, deep.log) for i in range(150)] + [buried]
got = run(B.keep_changelog(deep, key))
yes('a Changelog behind 150 newer archived threads is still found, not made again (#10867)',
    got is buried and not [x for x in deep.log if x[0] == 'create_thread'])
text = B.doc_with_footer(key, t)
yes('the post ends on a link to the thread', text.rstrip().endswith('in the Changelog thread, %s.*' % t.mention))
yes('and says the newest change', B.nice_date(B.C.CHANGES[key][-1][0]) in text and B.C.CHANGES[key][-1][1] in text)

# ---- 3. -Posts makes the thread first
src = open(os.path.join(HERE, 'Apply-Discord.py'), encoding='utf-8').read()
at = src.index('thread = await keep_changelog(ch, key)')
yes('-Posts makes the thread before it writes the post, and the post links it',
    at < src.index('await post(ch, doc_with_footer(key, thread), found)', at))

# ---- 4. the audit
ch = Channel('rules')
B.failed = []
t = run(B.keep_changelog(ch, key))
run(B.post(ch, B.doc_with_footer(key, t), {}))
yes('a doc in order: the audit says nothing', run(B.changelog_drift(ch, key, BOT)) == [])
bare = Channel('lore')
yes('no thread: the audit says so', run(B.changelog_drift(bare, 'LORE', BOT)) == ['it has no Changelog thread; -Posts makes it'])
t.msgs = t.msgs[:1]
d = run(B.changelog_drift(ch, key, BOT))
yes('missing lines: the audit counts them', any('missing %d change line' % (len(lines) - 1) in x for x in d))
ch2 = Channel('faq')
t2 = run(B.keep_changelog(ch2, 'FAQ'))
run(B.post(ch2, B.doc_with_footer('FAQ'), {}))
yes('a post without the link: the audit says so', run(B.changelog_drift(ch2, 'FAQ', BOT)) == ['its post does not link its Changelog thread; -Posts writes the link'])
yes('the audit reads every doc channel the plan writes', 'changelog_drift(ch, key, getattr(me, "id", None))' in src and "docs.append((ch, spec['key']))" in src)

# ---- 5. every written doc that is not a draft has a changelog
written = [k for k in B.doc_keys() if k not in B.C.DRAFTS]
yes('every doc the build writes, drafts aside, has change lines (%s)' % ', '.join(written),
    written and all(B.C.CHANGES.get(k) for k in written))
yes('and check_docs finds nothing missing', B.check_docs() == [])


# The plan and post writer share the same rendering for every maintained guide.
example = (
    "# Heading\n\nTwo lines of prose\nwrap as one.\n\n"
    "**Question?**\nA wrapped\nanswer.\n\n"
    "1. First point\n   continues here.\n2. Second point\n\n"
    "> Quote line one\n> Quote line two\n\n"
    "```text\nkeep\nthis spacing\n\nexactly\n```\n\n"
    "Two spaces stay here.  \nNext line."
)
expected = (example.replace("prose\nwrap", "prose wrap")
            .replace("wrapped\nanswer", "wrapped answer")
            .replace("point\n   continues", "point continues"))
yes('wrapping preserves headings, lists, quotes, code and explicit breaks',
    B.wrap_doc_prose(example) == expected)
plan_posts = B.plan_state()['posts']
yes('every maintained guide uses the same wrapping in the plan and published text',
    all(plan_posts[key]['words'] == B.doc_with_footer(key)
        and plan_posts[key]['words'].startswith(B.wrap_doc_prose(B.C.DOCS[key]).rstrip())
        and B.wrap_doc_prose(B.wrap_doc_prose(B.C.DOCS[key])) == B.wrap_doc_prose(B.C.DOCS[key])
        and B.C.DOCS[key].split() == B.wrap_doc_prose(B.C.DOCS[key]).split()
        for key in written))
yes('real guides wrap prose and retain Markdown list entries',
    "press Play." in B.wrap_doc_prose(B.C.DOCS['WELCOME'])
    and "lets you press Play." in B.wrap_doc_prose(B.C.DOCS['WELCOME'])
    and "\n3. Once " in B.wrap_doc_prose(B.C.DOCS['WELCOME'])
    and "character for good," in B.wrap_doc_prose(B.C.DOCS['GAMERULES'])
    and "\n- **Being held.**" in B.wrap_doc_prose(B.C.DOCS['GAMERULES']))

# ---- 6. the thread follows content.py (#3656)
key = 'LORE'
lore_paragraphs = B.C.DOCS[key].strip().split('\n\n')
yes("Discord lore wraps at the reader's width without a hard break inside paragraphs",
    all('\n' not in paragraph for paragraph in lore_paragraphs))
lines = B.change_lines(key)
ch = Channel('lore')
B.failed = []
t = run(B.keep_changelog(ch, key))
said = lines[-1] + ' Patrick confirmed it (#3656).'
t.msgs[-1].content = said
t.msgs.insert(1, Msg(t, 77, 'somebody else'))
ch.log[:] = []
run(B.keep_changelog(ch, key))
yes('a line reworded in content.py is reworded in the thread too',
    [m.content for m in t.msgs if m.author.id == BOT] == lines and said not in [m.content for m in t.msgs])
yes('  by taking down only that line and posting it again',
    [x for x in ch.log if x[0] in ('delete', 'thread.send')] == [('delete', said), ('thread.send', lines[-1])])
yes('  and somebody else\'s message stays', 'somebody else' in [m.content for m in t.msgs])
t.msgs = [m for m in t.msgs if m.author.id == BOT]
t.msgs[1].content = 'an older wording'
ch.log[:] = []
run(B.keep_changelog(ch, key))
yes('a line differing in the middle: it and the ones after it go, and are posted again in order',
    [m.content for m in t.msgs] == lines and
    [x[1] for x in ch.log if x[0] == 'delete'] == ['an older wording'] + lines[2:] and
    [x[1] for x in ch.log if x[0] == 'thread.send'] == lines[1:])
t.msgs.append(Msg(t, BOT, 'a line content.py no longer has'))
t.archived = True
ch.log[:] = []
d = run(B.changelog_drift(ch, key, BOT))
yes('the audit says a thread has a line content.py no longer has',
    any('1 line(s) content.py no longer has' in x for x in d))
run(B.keep_changelog(ch, key))
yes('a line taken out of content.py goes, and nothing is posted again',
    [m.content for m in t.msgs] == lines and not [x for x in ch.log if x[0] == 'thread.send'])
yes('  in an archived thread, opened before the delete',
    ch.log.index(('thread.edit', {'archived': False})) < ch.log.index(('delete', 'a line content.py no longer has')))
ch.log[:] = []
run(B.keep_changelog(ch, key))
yes('a thread already in order is asked nothing', ch.log == [])

# ---- 7. check_docs refuses what a public line never says (#3656)
guide = Channel('server-progression-and-economy')
thread = run(B.keep_changelog(guide, 'ECONOMY'))
run(B.post(guide, B.doc_with_footer('ECONOMY', thread), {}))
guide.msgs.extend(Msg(guide, 77, 'Discussion %d' % i) for i in range(60))
yes('a busy discussion guide still links its Changelog through its pinned parts',
    run(B.changelog_drift(guide, 'ECONOMY', BOT)) == [])

# ---- 7. check_docs refuses what a public line never says (#3656)
saved = B.C.CHANGES[key]
try:
    B.C.CHANGES[key] = saved[:-1] + [(saved[-1][0], saved[-1][1] + ' Patrick confirmed it (#3656).', saved[-1][2])]
    bad = B.check_docs()
    yes('check_docs refuses a change line with an issue number and a team member\'s name',
        len([b for b in bad if b.startswith('LORE, its change line of')]) == 2
        and any('issue or pull request number' in b for b in bad)
        and any('name of somebody on the team' in b for b in bad))
finally:
    B.C.CHANGES[key] = saved
saved = B.C.DOCS['FACTIONS']
try:
    B.C.DOCS['FACTIONS'] = saved + '\nClaude wrote this.'
    yes('and live words with one', any(b.startswith('FACTIONS, its words: a name') for b in B.check_docs()))
finally:
    B.C.DOCS['FACTIONS'] = saved
yes('a channel name such as #test-findings is not a number', B.C.not_public('Bugs go in #test-findings.') == [])
yes('and check_docs finds nothing in the docs as they are', B.check_docs() == [])

# ---- 8. only what changed, and what the bot keeps goes under the words
B.discord.ui.View.from_message = staticmethod(lambda m, timeout=None: ('view of', m.content))
ch = Channel('welcome')
t = Thread(950, 'Changelog', ch.log)
text = B.doc_with_footer('WELCOME', t)
ch.msgs = [Msg(ch, BOT, 'Changelog', T.thread_created), Msg(ch, BOT, '**Pings**', components=['buttons']),
           Msg(ch, 77, 'somebody else')]
B.failed = []
run(B.post(ch, text, {}))
order = [(m.type, m.content) for m in ch.msgs]
yes('a first post sends its words, then the buttons go under them and the thread line goes',
    order[0] == (T.default, 'somebody else') and order[-1] == (T.default, '**Pings**')
    and ch.msgs[-1].components and (T.thread_created, 'Changelog') not in order
    and not B.failed)
n = len([m for m in ch.msgs if m.author.id == BOT and m.type == T.default and not m.components])
ch.log[:] = []
run(B.post(ch, text, {}))
yes('a post already right is asked nothing: no edit, no send, no delete', ch.log == [])
yes('  and the audit says nothing of what the bot keeps there', run(B.kept_drift(ch, BOT)) == [])
first = [m for m in ch.msgs if m.author.id == BOT and m.type == T.default and not m.components][0]
first.content = 'an older wording'
run(B.post(ch, text, {}))
yes('a changed post is edited where it is, and nothing is sent or taken down',
    [x[0] for x in ch.log] == ['edit'] and first.content != 'an older wording')
yes('  and the buttons stay under the words', ch.msgs[-1].components)
words = [m for m in ch.msgs if m.author.id == BOT and m.type == T.default and not m.components]
ch.msgs.remove(words[-1])
ch.msgs.insert(0, words[-1])  # an older extra post the words no longer need
ch.msgs.append(Msg(ch, BOT, 'an extra post'))
ch.log[:] = []
run(B.post(ch, 'short words', {}))
mine = [m.content for m in ch.msgs if m.author.id == BOT and m.type == T.default and not m.components]
yes('words that need fewer posts: the first is edited and the rest taken down',
    mine == ['short words'] and not [x for x in ch.log if x[0] == 'send'])
ch.log[:] = []
long_text = '\n\n'.join(['x' * 1500, 'y' * 1500])
run(B.post(ch, long_text, {}))
mine = [m.content for m in ch.msgs if m.author.id == BOT and m.type == T.default and not m.components]
yes('words that need more posts: only the extra one is sent, before the first is edited',
    mine == ['x' * 1500, 'y' * 1500] and [x[0] for x in ch.log if x[0] in ('send', 'edit')] == ['send', 'edit'])
yes('  and the buttons are sent again under it and the old ones taken down',
    ch.msgs[-1].components and len([m for m in ch.msgs if m.components]) == 1
    and ('send buttons', '**Pings**') in ch.log)

rules = Channel('rules')
gate = Msg(rules, BOT, B.RULES_GATE_FIRST_LINE + '\n\nReact here.')
rules.msgs = [Msg(rules, BOT, 'Changelog', T.thread_created), gate]
B.failed = []
rt = Thread(951, 'Changelog', rules.log)
run(B.post(rules, B.doc_with_footer('RULES', rt), {}))
yes('the Member reaction message is never sent again or taken down',
    gate in rules.msgs and not [x for x in rules.log if x[1:] == (gate.content,)])
d = run(B.kept_drift(rules, BOT))
yes('  and the audit says it sits above the words', d == [
    'the Member reaction message sits above its words; the bot\'s next start moves it under them, with who reacted'])
ch = Channel('faq')
ch.msgs = [Msg(ch, BOT, 'Changelog', T.thread_created), Msg(ch, BOT, '**Pings**', components=['buttons']),
           Msg(ch, BOT, B.doc_with_footer('FAQ', Thread(952, 'Changelog', ch.log)))]
d = run(B.kept_drift(ch, BOT))
yes('the audit says a thread line and buttons above the words, each with what -Posts does',
    len(d) == 2 and any('"started a thread" line' in x and '-Posts takes it away' in x for x in d)
    and any('buttons sit above its words; -Posts puts them under' in x for x in d))

# ---- 9. a line Discord adds is not a change line; a line twice is said (#4876)
key = 'LORE'
lines = B.change_lines(key)
ch = Channel('lore')
B.failed = []
t = run(B.keep_changelog(ch, key))
run(B.post(ch, B.doc_with_footer(key, t), {}))
notice = Msg(t, BOT, '', T.pins_add)
t.msgs.insert(1, notice)
ch.log[:] = []
run(B.keep_changelog(ch, key))
yes('a pin notice Discord adds under the bot\'s name is left where it is, and nothing is asked of the thread',
    ch.log == [] and notice in t.msgs and [m.content for m in t.msgs if m is not notice] == lines)
yes('  and the audit says nothing of it', run(B.changelog_drift(ch, key, BOT)) == [])
t.msgs.remove(notice)
twice = Msg(t, BOT, lines[0])
t.msgs.append(twice)
yes('a thread holding a line twice: the audit says so',
    run(B.changelog_drift(ch, key, BOT)) == ['its Changelog thread has its lines out of order or twice; -Posts puts them right'])
t.msgs.remove(twice)
t.msgs[0], t.msgs[1] = t.msgs[1], t.msgs[0]
yes('a thread with its lines out of order: the audit says so',
    run(B.changelog_drift(ch, key, BOT)) == ['its Changelog thread has its lines out of order or twice; -Posts puts them right'])
run(B.keep_changelog(ch, key))
yes('  and keep_changelog puts them back in order', [m.content for m in t.msgs] == lines)

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
