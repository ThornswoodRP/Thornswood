"""
test-9785-news-waits-on-deployment.py

  python .\\bot\\tests\\test-9785-news-waits-on-deployment.py

#9785. A Main Server change (only the bot or the site) was said live in
#updates on the first of its build's Deployments the bot read, though Dev,
Site and Discord bot each succeed or fail on their own: a site change the
Site Deployment refused was still announced once Dev took the build. Now:

  - each change knows the Deployments its files ride, by App-Part.ps1's list:
    the site's app files ride Site, bot.py and the modules it imports ride
    Discord bot, the Discord plan and the site documents need receipts, and
    tests and READMEs beside them change nothing anybody sees;
  - a change is posted once every Deployment it rides has put in its build or
    a later one, and never on Dev's news, nor on the other app's;
  - a change that rides no Deployment waits, said once, and is never posted
    as live on a guess;
  - a change still waiting is not lost when a newer build's news replaces its
    own (the agent leaves the newest news only), and goes when its
    Deployment catches up, at that Deployment's time;
  - a build dev refused still has its changes said by the site's or the bot's
    news (#9784), and Main's news, a hotfix's too, says none of them live;
  - one whose Deployment went in over two days ago is written down, not posted;
    every one that is told goes in the day's one post (#10489).

The real bot module is imported. Never connects to anything.
"""
import os
import sys
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import asyncio
import json
import tempfile
import time

os.environ.setdefault('DISCORD_TOKEN', 'not-a-real-token')
os.environ.pop('GITHUB_TOKEN', None)
os.environ['GITHUB_TOKEN_FILE'] = ''

import harness_bot  # noqa: E402

bot = harness_bot.whole()
FAIL = []
NOW = 1_800_000_000 + 18 * 3600   # 7 PM in the mountains, after the day's post is due


def yes(what, cond):
    if not cond:
        FAIL.append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what)


def stamp(t):
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(t))


def doc(env, tag, at):
    return {'environment': env, 'tag': tag, 'name': tag, 'body': '- A line.',
            'url': 'https://github.com/O/R/releases/tag/' + tag, 'commit': '0' * 40,
            'deployedUtc': stamp(at)}


class World:
    def __init__(self):
        self.posts = []

    async def send(self, channel, parts):
        self.posts.append((channel, parts))
        return type('Msg', (), {'id': 700 + len(self.posts)})()

    def save(self, state):
        pass


def about_of(table):
    async def about(tag):
        return table.get(tag)
    return about


def run(state, w, docs, table, now=NOW):
    return asyncio.run(bot.news_once(state, docs, w.send, w.save, now=now, about=about_of(table), day=day))


async def day(changes, staff):
    """One line for each change, as NoteRules.cs joins them; this harness is
       about when a change is told (test-5187-release-news.py has the words)."""
    return '' if staff else '\n'.join(['The day'] + ['- ' + c['body'] for c in changes])


def change(words):
    return {'body': words, 'files': []}


def titles(w):
    """Every website and Discord change told in #updates."""
    return [line[2:] for c, p in w.posts if c == 'main' for line in p['description'].split('\n') if line != '- A line.']


# ---- which Deployment a file rides ------------------------------------------
with open(os.path.join(os.path.dirname(HERE), 'scripts', 'release', 'App-Part.ps1'), encoding='utf-8') as f:
    part = f.read()
with open(os.path.join(os.path.dirname(HERE), 'scripts', 'deploy', 'Bot-Code.ps1'), encoding='utf-8') as f:
    bot_code = f.read()
mods = bot.bot_modules()
yes('the bot\'s modules are read from bot.py\'s imports (%d)' % len(mods),
    'bot_news.py' in mods and 'bot_core.py' in mods and 'harness_bot.py' not in mods)
yes('the site\'s app files ride Site',
    all(bot.deployment_of(f) == 'site' for f in
        ('site/server.js', 'site/lib/characters.js', 'site/public/home.js', 'site/data/site/privacy.md')))
yes('bot.py, its modules and what goes beside them ride Discord bot',
    all(bot.deployment_of(f) == 'discord' for f in
        ('bot/bot.py', 'bot/bot_news.py', 'bot/trust.py', 'bot/factions.json', 'bot/assets/join-card.png')))
yes('the Discord plan and individual site documents wait on their own box runs',
    bot.deployment_of('bot/content.py') == bot.deployment_of('bot/Apply-Discord.py') == 'plan'
    and bot.deployment_of('site/data/help.md') == 'document:help.md'
    and all(bot.deployment_of(f) == bot.NO_DEPLOYMENT for f in
        ('bot/server-icon-512.png',
         'bot/bot_not_imported.py')))
yes('tests, READMEs and files outside the bot and the site change nothing to wait on',
    all(bot.deployment_of(f) is None for f in
        ('bot/tests/test-x.py', 'site/tests/test-y.js', 'bot/README.md', 'docs/x.md', 'tests/z.js')))
yes('  the same lists App-Part.ps1 puts in each part',
    all(("'%s'" % p.split('/', 1)[1].rstrip('/')) in part for p in bot.SITE_PART)
    and all(("'%s'" % f) in part for f in ('staff-channel.txt', 'dev-channel.txt', 'news-channel.txt',
                                           'requirements.txt', 'factions.json', 'bot/assets/join-card.png'))
    and all(f in part or f in bot_code
            for f in ("'bot.py', '_pyguard.py', 'trust.py', 'card.py'",)))
yes('a change\'s Deployments are each part once, sorted',
    bot.deployments_of(['site/lib/a.js', 'bot/bot_news.py', 'site/server.js', 'docs/x.md']) == ['discord', 'site']
    and bot.deployments_of(['bot/content.py', 'bot/bot_news.py']) == ['discord', 'plan'])

# #11068. The inbox cleanup removed the import and the file together.
# Today's bot no longer lists the import. Read the actual file changes in
# both orders, without consulting the live repository or sending anything.
def retired_change(items):
    api = bot.GITHUB_API + '/repos/' + bot.KNOWN_REPO
    fixture = {
        '/releases?per_page=100': [{'tag_name': 'build-1.3.59'}],
        '/compare/build-1.3.59...build-1.3.60':
            {'commits': [{'commit': {'message': 'Finish the inbox migration (#10403)'}}]},
        '/pulls/10403': {'body': 'The inbox is sorted'},
        '/pulls/10403/files?per_page=100&page=1': items,
    }
    original = bot.pr_release_notes
    try:
        bot.pr_release_notes = lambda bodies: [(b, []) for b in bodies]
        return bot.release_about('build-1.3.60', lambda url: fixture[url.removeprefix(api)])
    finally:
        bot.pr_release_notes = original


entry = {'filename': 'bot/bot.py', 'status': 'modified',
         'patch': '@@ -210,7 +210,6 @@\n import bot_inbox\n-import bot_inbox_backlog  # noqa: E402,F401\n'}
removed = {'filename': 'bot/bot_inbox_backlog.py', 'status': 'removed'}
cleanup = retired_change([removed, {'filename': 'bot/bot_ready.py'}, entry])
yes('removing a shipped module retires it on the Discord deployment',
    cleanup['live'][0][3] == ['discord'] and removed['filename'] in cleanup['live'][0][1]['files'])
state, w = {}, World()
run(state, w, [doc('site', 'build-1.3.60', NOW - 41)], {'build-1.3.60': cleanup})
yes('the site does not release news of a retired bot module', not titles(w))
for _ in range(2):
    run(state, w, [doc('discord', 'build-1.3.60', NOW - 21)], {'build-1.3.60': cleanup})
yes('the retirement goes out exactly once with its Discord deployment',
    titles(w) == ['The inbox is sorted'] and 'build-1.3.60' not in state['said']['live-wait'])
renamed = {'filename': 'bot/bot_inbox.py', 'status': 'renamed', 'previous_filename': removed['filename']}
mixed = retired_change([entry, renamed, {'filename': 'bot/content.py'}, {'filename': 'site/data/help.md'}])
yes('a renamed module accounts for both names without releasing a plan or document early',
    mixed['live'][0][3] == ['discord', 'document:help.md', 'plan'] and
    {removed['filename'], renamed['filename']}.issubset(mixed['live'][0][1]['files']))
yes('a missing patch, a different import or a file that was not removed still waits',
    all(bot.NO_DEPLOYMENT in retired_change(pair)['live'][0][3] for pair in
        [[{'filename': 'bot/bot.py'}, removed],
         [entry, dict(removed, filename='bot/bot_not_imported.py')],
         [entry, dict(removed, status='modified')],
         [dict(entry, patch=' import bot_inbox_backlog\n'), removed]]))


# ---- a change waits on its own Deployment ------------------------------------
SITE_CHANGE = (9001, change('The map shows every hold'), ['site'], ['site'])
BOT_CHANGE = (9002, change('The bot answers faster'), ['Discord'], ['discord'])
PLAN_CHANGE = (9003, change('A new channel for trades'), ['Discord'], [bot.NO_DEPLOYMENT])
TABLE = {'build-1.3.60': {'areas': ['game server'], 'live': [SITE_CHANGE, BOT_CHANGE, PLAN_CHANGE]},
         'build-1.3.61': {'areas': ['game server'], 'live': []}}

state, w = {}, World()
done = run(state, w, [doc('dev', 'build-1.3.60', NOW - 60)], TABLE)
yes('Dev taking the build says no Main Server change is live',
    titles(w) == [] and 'build-1.3.60' not in state['said'].get('live', {}))
yes('  each waiting change is said once in the log',
    ('main-server', '#9001', 'waits on the site Deployment of build-1.3.60 or later') in done
    and ('main-server', '#9003', 'waits on a box run no Deployment records') in done)
done = run(state, w, [doc('dev', 'build-1.3.60', NOW - 60)], TABLE)
yes('  and not again on the next pass', not [d for d in done if d[0] == 'main-server'])

# The site refused 1.3.60 and is still on 1.3.59; the bot took 1.3.60.
done = run(state, w, [doc('dev', 'build-1.3.60', NOW - 60), doc('site', 'build-1.3.59', NOW - 50),
                      doc('discord', 'build-1.3.60', NOW - 40)], TABLE)
yes('a site change the Site Deployment has not put in is not said live; the bot\'s change is',
    titles(w) == ['The bot answers faster'])

# Dev moves on to 1.3.61 before the site catches up: the newest news replaces 1.3.60's.
run(state, w, [doc('dev', 'build-1.3.61', NOW - 30), doc('site', 'build-1.3.59', NOW - 50),
               doc('discord', 'build-1.3.60', NOW - 40)], TABLE)
yes('  a waiting change is kept when its build\'s news is gone',
    'build-1.3.60' in state['said']['live-wait'] and titles(w) == ['The bot answers faster'])
run(state, w, [doc('dev', 'build-1.3.61', NOW - 30), doc('site', 'build-1.3.62', NOW + 86390),
               doc('discord', 'build-1.3.60', NOW - 40)], TABLE, now=NOW + 86400)
yes('  and goes with the next day\'s post once the site puts in that build or a later one',
    titles(w) == ['The bot answers faster', 'The map shows every hold'])
yes('the change that rides no Deployment is never said live on a guess',
    'A new channel for trades' not in titles(w) and '9003' not in state['said']['live-pr']
    and 'build-1.3.60' in state['said']['live-wait'] and 'build-1.3.60' not in state['said']['live'])
yes('  and the rest of its build is not said twice',
    len(titles(w)) == 2 and set(state['said']['live-pr']) == {'9001', '9002'})

# A change whose Deployment went in over two days ago.
state, w = {}, World()
TABLE2 = {'build-1.3.70': {'areas': [], 'live': [(9010, change('Old news'), ['site'], ['site'])]}}
run(state, w, [doc('site', 'build-1.3.69', NOW - 60)], TABLE2, now=NOW)
state['said'].setdefault('live-wait', {}).setdefault('build-1.3.70', {'at': NOW, 'told': [9010]})
run(state, w, [doc('site', 'build-1.3.70', NOW - 3 * 86400)], TABLE2, now=NOW)
yes('a change whose Deployment went in over two days ago is written down, not posted',
    titles(w) == [] and state['said']['live-pr'].get('9010', {}).get('how') == 'old'
    and 'build-1.3.70' in state['said']['live'] and 'build-1.3.70' not in state['said']['live-wait'])

# A change of the bot and the site waits for both.
state, w = {}, World()
TABLE3 = {'build-1.3.80': {'areas': [], 'live': [(9020, change('Both'), ['site', 'Discord'], ['discord', 'site'])]}}
run(state, w, [doc('site', 'build-1.3.80', NOW - 60)], TABLE3)
yes('a change riding the site and the bot waits for the bot too', titles(w) == [])
run(state, w, [doc('site', 'build-1.3.80', NOW - 60), doc('discord', 'build-1.3.81', NOW - 5)], TABLE3)
yes('  and goes when both have it', titles(w) == ['Both'])

# Only the Dev Deployment is dev news (#9784). A build dev refused reaches the
# site all the same, and its site change is live there.
state, w = {}, World()
TABLE5 = {'build-1.3.63': {'areas': [], 'live': [SITE_CHANGE, BOT_CHANGE]}}
run(state, w, [doc('dev', 'build-1.3.62', NOW - 90), doc('site', 'build-1.3.63', NOW - 30)],
    dict(TABLE5, **{'build-1.3.62': {'areas': [], 'live': []}}))
yes('a build dev refused has its site change said once the site has it, and not the bot\'s',
    titles(w) == ['The map shows every hold'] and 'build-1.3.63' not in state['said']['dev']
    and 'build-1.3.63' in state['said']['live-wait'])

# Main's own release, a hotfix with a later number here, runs neither app.
state, w = {}, World()
run(state, w, [doc('dev', 'build-1.3.63', NOW - 60)], TABLE5)
run(state, w, [doc('dev', 'build-1.3.63', NOW - 60), doc('main', 'build-1.3.64', NOW - 10)], TABLE5)
yes('Main running a later build says no site or bot change live',
    'build-1.3.64' in state['said']['main'] and not state['said']['live-pr']
    and set(state['said']['live-wait']) == {'build-1.3.63'})

# A change touching only what nobody sees beside docs goes with its build's news.
state, w = {}, World()
TABLE4 = {'build-1.3.90': {'areas': [], 'live': [(9030, change('Words'), ['Discord'], [])]}}
run(state, w, [doc('dev', 'build-1.3.90', NOW - 60)], TABLE4)
yes('a change that waits on no Deployment goes with its build\'s news', titles(w) == ['Words'])

# #9798: a docs run for a different page cannot release this mixed change.
with tempfile.TemporaryDirectory() as folder:
    def receipt(name, sha, at):
        with open(os.path.join(folder, 'applied-' + name + '.json'), 'w') as f:
            json.dump({'commit': sha, 'deployedUtc': stamp(at)}, f)

    def compare(url):
        calls.append(url)
        return {'status': 'ahead' if 'a' * 40 in url else 'behind'}

    calls, cache = [], {}

    async def box(tag, rides, commit):
        return bot.box_builds(tag, rides, bot.box_receipts(folder), cache, commit, compare)

    state, w = {}, World()
    mixed = (9998, change('Help is here'), ['site', 'Discord'], ['site', 'document:help.md', 'plan'])
    tag = 'build-1.3.95'
    docs = [doc('site', tag, NOW - 90)]

    def poll():
        asyncio.run(bot.news_once(state, docs, w.send, w.save, now=NOW,
                                  about=about_of({tag: {'live': [mixed]}}), box=box, day=day))

    receipt('plan', 'a' * 40, NOW - 40)
    receipt('tests.md', 'a' * 40, NOW - 30)
    receipt('help.md', 'bad', NOW - 20)
    poll()
    yes('a partial deploy and a malformed receipt leave the note waiting', not titles(w))
    receipt('help.md', 'b' * 40, NOW - 20)
    poll()
    yes('a build ahead of the applied document still waits', not titles(w))
    receipt('help.md', 'a' * 40, NOW - 10)
    poll()
    poll()
    yes('one post after the last application, comparisons reused across passes',
        titles(w) == ['Help is here'] and len(calls) == 2)
    yes('without a verified merge every box comparison still requires the complete tag',
        all('/compare/' + tag + '...' in url for url in calls))

    # One copy went live before the next build. Its receipt covers the
    # earlier change only, even though both changes share a tag.
    tag = 'build-1.3.60'
    earlier, later, applied = '1' * 40, '2' * 40, '3' * 40
    api = bot.GITHUB_API + '/repos/' + bot.KNOWN_REPO
    fixture = {
        '/releases?per_page=100': [{'tag_name': 'build-1.3.59'}],
        '/compare/build-1.3.59...build-1.3.60': {'commits': [
            {'sha': earlier, 'commit': {'message': 'First edit (#9011)'}},
            {'sha': later, 'commit': {'message': 'Second edit (#9012)'}},
            {'sha': '4' * 40, 'commit': {'message': 'Build later'}}]},
        '/pulls/9011': {'body': 'First edit', 'merged': True, 'merge_commit_sha': earlier},
        '/pulls/9012': {'body': 'Second edit', 'merged': True, 'merge_commit_sha': later},
        '/pulls/9011/files?per_page=100&page=1': [{'filename': 'site/data/help.md'}],
        '/pulls/9012/files?per_page=100&page=1': [{'filename': 'site/data/help.md'}],
    }
    original = bot.pr_release_notes
    try:
        bot.pr_release_notes = lambda bodies: [(b, []) for b in bodies]
        def edits():
            return bot.release_about(tag, lambda url: fixture[url.removeprefix(api)])
        info = edits()
        fixture['/pulls/9011']['merge_commit_sha'] = later
        fixture['/pulls/9012']['merged'] = False
        yes('a mismatched PR number and an unmerged PR cannot replace the tag check',
            all('commit' not in c for _, c, _, _ in edits()['live']))
    finally:
        bot.pr_release_notes = original

    state, w, calls, cache = {}, World(), [], {}
    docs = [doc('site', tag, NOW - 90)]

    def compare_edits(url):
        pair = url.split('/compare/')[-1].split('?')[0]
        calls.append(pair)
        return {'status': {earlier + '...' + applied: 'ahead',
                           later + '...' + applied: 'behind',
                           later + '...' + later: 'identical'}.get(pair, 'diverged')}

    async def box_edits(tag, rides, commit):
        return bot.box_builds(tag, rides, bot.box_receipts(folder), cache, commit, compare_edits)

    def poll_edits(now=NOW):
        asyncio.run(bot.news_once(state, docs, w.send, w.save, now=now,
                                  about=about_of({tag: info}), box=box_edits, day=day))

    receipt('help.md', '5' * 40, NOW - 80)
    poll_edits()
    yes('a copy from a divergent branch releases neither change', not titles(w))
    receipt('help.md', applied, NOW - 40)
    incomplete = bot.box_builds(tag, ['document:help.md'], bot.box_receipts(folder), cache, earlier, lambda _: {})
    yes('an incomplete comparison cannot release the note or prevent another read',
        not incomplete and (earlier, applied) not in cache)
    poll_edits()
    poll_edits()
    yes('an applied document releases only the edit it contains before the build tag',
        titles(w) == ['First edit'] and tag in state['said']['live-wait'])
    yes('separate edits compare with the same copy once each',
        calls.count(earlier + '...' + applied) == calls.count(later + '...' + applied) == 1)
    receipt('help.md', later, NOW - 10)
    poll_edits()
    yes('an exact second merge still respects one daily post', titles(w) == ['First edit'])
    poll_edits(NOW + 86400)
    poll_edits(NOW + 86400)
    yes('the next daily post includes the second edit exactly once',
        titles(w) == ['First edit', 'Second edit'] and tag not in state['said']['live-wait'])

print('')
print('%d failed' % len(FAIL))
sys.exit(1 if FAIL else 0)
