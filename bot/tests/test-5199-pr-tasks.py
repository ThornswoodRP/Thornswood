"""
test-5199-pr-tasks.py

The pull request's check on its test tasks (#5199, bot/pr_tasks.py): it
reads the "Test task for #N" blocks the way .github/workflows/done-on-merge.yml
does, and holds each against the bot's own post rules before the merge.

It holds:
  - the grammar is done-on-merge.yml's: the same patterns are in that
    workflow's text, a block ends where that workflow ends one (a heading, a
    "---" line, an emoji line, the next block, a Release note or Whose work
    line, and after a blank line any line that is not the test task's own,
    #8127), and Dev is decided the same way;
  - a good Main and a good Dev test task pass, and so does a body with none;
  - each post rule is refused before the merge: a long title, no Server line,
    a link, code, a footer, unnumbered steps, a Dev step a workflow could do,
    ordinary steps marked Dev, a staff command in a Main one;
  - a Main body longer than the bot's first post, two of one kind for one
    issue, and a body that also closes the issue are refused;
  - with an issue reader: a missing issue, a pull request and a closed issue
    are refused, and an open issue passes;
  - main() exits 1 on a bad body and 0 on a good one, and says when it could
    not read the issues;
  - with a token it reads the body from GitHub, by number or through the one
    open pull request a branch heads, and passes a branch with none;
  - a "Known issue for #N" block is read with done-on-merge.yml's pattern,
    held to the bot's rules for known issue posts and to an open finding,
    and every open finding the body names with no test task needs one, or
    "unchanged" (#7080); the engine pin's pull request is not asked.
  - a closing word before another repository's reference or before a pull
    request fails the check, in the body, the title and each commit, and a
    first pull_request event reads no more of GitHub for it (Thornswood-Ops
    #446, bot/closing_words.py);
  - an issue the merge closes is the one the body, the title or a commit
    message names after a closing word as #N, owner/name#N or its link, so a
    test task or a "No test task" line for it is refused in each (#10640);
  - each open issue named with Refs and not closed says which it is (#8144):
    a test task, "No test task for #N:" or "More to come on #N:", read with
    done-on-merge.yml's pattern; a bare Refs, two of them, one beside Closes
    and one with no Refs are refused, comments and fences say nothing, and
    the engine pin's pull request is not asked.

The real bot module is imported. Never connects to anything.
"""
import os
import sys
# bot\, the folder above: the bot's tests sit in bot\tests (#5341), and
# _pyguard and the bot are found from there.
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import contextlib
import io
import json
import tempfile

os.environ.setdefault('DISCORD_TOKEN', 'not-a-real-token')
os.environ.pop('GITHUB_TOKEN', None)
os.environ['GITHUB_TOKEN_FILE'] = ''  # nor the box admin service's (#5184)

import harness_bot  # noqa: E402

bot = harness_bot.whole()
import pr_tasks  # noqa: E402

FAIL = []


def yes(what, cond):
    if not cond:
        FAIL.append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what)


def rules_of(body, reader=None):
    got, _skipped = pr_tasks.problems(body, reader, bot=bot)
    return [r for _b, rs in got for r in rs]


def has(rules, word):
    return any(r.startswith(word) for r in rules)


MAIN = ('Test task for #101: Forge makes a dagger\n'
        'Server: Main\n'
        '1. Go to the forge outside Whiterun.\n'
        '2. Make an iron dagger.\n'
        'What should happen: you get one dagger.\n')
DEV = ('Test task for #102: Spawned wolf answers\n'
       'Server: Dev\n'
       '1. Join dev with the dev launcher and type /spawn wolf in chat.\n'
       '2. Watch the wolf.\n'
       'What should happen: a wolf appears.\n')

# ---- the grammar is done-on-merge.yml's
wf = open(os.path.join(HERE, '..', '.github', 'workflows', 'done-on-merge.yml'),
          encoding='utf-8').read()
for ps in (r"'^\s*Test task for #(\d+)\s*:\s*(.+?)\s*$'", r"'^\s*#{1,6}\s'",
           r"'^\s*---\s*$'", r"'^\s*[\uD800-\uDBFF]'", r"'^\s*Server\s*:\s*Dev\s*(\n|$)'"):
    yes('done-on-merge.yml still reads with %s, the pattern pr_tasks.py copies' % ps, ps in wf)
yes('  and pr_tasks.py holds the same text',
    pr_tasks.START.pattern == r'^\s*Test task for #(\d+)\s*:\s*(.+?)\s*$'
    and pr_tasks.HEADING.pattern == r'^\s*#{1,6}\s'
    and pr_tasks.RULE.pattern == r'^\s*---\s*$'
    and pr_tasks.DEV_LINE.pattern == r'^\s*Server\s*:\s*Dev\s*(\n|$)')

body = ('## What changed\n\nRefs #101\n\n' + MAIN + '\n' + DEV
        + '\n### Which parts\n- [x] The gamemode\n\n'
        + '\U0001f916 Generated with [Claude Code](https://claude.com/claude-code)\n')
got = pr_tasks.blocks(body)
yes('two blocks read, in order', [b['issue'] for b in got] == [101, 102])
yes('  the first is Main and the second Dev', [b['kind'] for b in got] == ['Main', 'Dev'])
yes('  a block ends at the next block', 'Spawned' not in got[0]['steps'])
yes('  and at a heading', 'Which parts' not in got[1]['steps'])
yes('  its steps are trimmed and begin with the Server line',
    got[0]['steps'].startswith('Server: Main\n1. Go') and got[0]['steps'].endswith('one dagger.'))
got = pr_tasks.blocks(MAIN + '\n---\nmore text\n')
yes('a "---" line ends a block', 'more text' not in got[0]['steps'])
got = pr_tasks.blocks(MAIN + '\U0001f916 Generated with Claude Code\n')
yes('an emoji line ends a block', 'Generated' not in got[0]['steps'])
yes('a block with no Server: Dev line is Main, as done-on-merge.yml reads it',
    pr_tasks.blocks('Test task for #1: A thing\n1. Do it.\n')[0]['kind'] == 'Main')
yes("the template's own example, #N, is not a block", pr_tasks.blocks(
    'Test task for #N: <title, at most 45 characters>\nServer: Main\n') == [])
yes('the comment written for a block is "Test task: <title>" and the steps',
    pr_tasks.comment_of(pr_tasks.blocks(MAIN)[0]).startswith('Test task: Forge makes a dagger\nServer: Main\n1. '))

# ---- only the test task's own lines (#8127)
for ps in (r"'(?i)^\s*(?:Release note|Whose work)\s*:'",
           r"'(?i)^\s*(?:\d+[.)]\s|What should happen\s*:|What it checks\s*:|Server\s*:|(?:needs\s+)?Build\s*:)'"):
    yes('done-on-merge.yml still reads with %s, the pattern pr_tasks.py copies' % ps, ps in wf)
yes('  and pr_tasks.py holds the same text',
    pr_tasks.FIELD.pattern == r'(?i)^\s*(?:Release note|Whose work)\s*:'
    and pr_tasks.OWN.pattern == r'(?i)^\s*(?:\d+[.)]\s|What should happen\s*:|What it checks\s*:|Server\s*:|(?:needs\s+)?Build\s*:)')
yes('  and the bot refuses a post with the same lines',
    bot.TASK_OWN_LINE.pattern == pr_tasks.OWN.pattern)
# The shape of 74 of the 263 Main posts up on 6 Dec 2026 and of PR #4620's
# body: the Release note block, Whose work and a review note under the task.
TAIL = ('\nRelease note: Forge makes daggers\n- You can make an iron dagger.\n\n'
        'Whose work: mine\n\n\nCurrent-head review also covers held Enter.\n')
got = pr_tasks.blocks(MAIN + TAIL + '\n## Before you send it\n')
yes('a Release note line ends a block, and nothing under it is copied',
    got[0]['steps'].endswith('one dagger.') and 'Release note' not in got[0]['steps']
    and 'Whose work' not in got[0]['steps'] and 'Current-head' not in got[0]['steps'])
yes('  even with no blank line above it',
    'Release note' not in pr_tasks.blocks(MAIN + 'Release note: Forge makes daggers\n- x\n')[0]['steps'])
yes('a Whose work line ends a block',
    'Whose work' not in pr_tasks.blocks(MAIN + '\nWhose work: mine\n')[0]['steps'])
got = pr_tasks.blocks(MAIN + '\nDraft pending independent source review and exact-head CI.\n')
yes('a draft note after a blank line ends a block', 'Draft' not in got[0]['steps'])
got = pr_tasks.blocks(MAIN + '\n- [x] The gamemode on the dev server\n')
yes("  and so do the template's checkboxes", '[x]' not in got[0]['steps'])
got = pr_tasks.blocks('Test task for #7: A thing\nServer: Main\n\n1. Do it.\n\n2. Again.\n\n'
                      'What should happen: it works.\n\nRelease note: none\n')
yes('a blank line before a step or the What should happen line keeps the block going',
    got[0]['steps'] == 'Server: Main\n\n1. Do it.\n\n2. Again.\n\nWhat should happen: it works.')
got = pr_tasks.blocks('Test task for #8: Dev thing\nServer: Dev\n\nBuild: dev release x\n\n'
                      '1. Read it.\nWhat should happen: it prints.\n')
yes('  and before a Build line', 'Build: dev release x' in got[0]['steps'] and got[0]['kind'] == 'Dev')
got = pr_tasks.blocks('Test task for #8: Dev thing\nServer: Dev\n\nWhat it checks: the log line.\n\n'
                      '1. Read it.\nWhat should happen: it prints.\n')
yes('  and before the Dev shape\'s What it checks line', 'What it checks' in got[0]['steps']
    and got[0]['steps'].endswith('it prints.'))
yes('a known issue block ends at a Release note line too', pr_tasks.known_blocks(
    'Known issue for #9: Doors stick\nWhat happens: they stick.\nRelease note: none\n')[0]['text']
    == 'What happens: they stick.')
yes('a Main test task with no What should happen line is refused before the merge',
    any('What should happen' in r for r in rules_of(MAIN.replace('What should happen: you get one dagger.\n', ''))))

# ---- good bodies pass
yes('a good Main test task passes', rules_of(MAIN) == [])
yes('a good Dev test task passes', rules_of(DEV) == [])
yes('both in one body pass', rules_of(MAIN + DEV) == [])
yes('a body with no test task has nothing to refuse', pr_tasks.problems('Closes #9', None, bot=bot)[0] == [])

# ---- each post rule, before the merge
yes('a title over 45 characters is refused', has(rules_of(
    MAIN.replace('Forge makes a dagger', 'Forge makes a dagger and a sword and a shield too')), 'Format'))
yes('no Server line is refused (the bot would refuse the post)',
    has(rules_of(MAIN.replace('Server: Main\n', '')), 'Format'))
yes('a link is refused', has(rules_of(MAIN.replace('one dagger', 'one dagger, see https://x.y')), 'Format'))
yes('code is refused', has(rules_of(MAIN.replace('iron dagger', '`iron dagger`')), 'Format'))
yes('an issue number in the steps is refused', has(rules_of(MAIN.replace('Whiterun', 'Whiterun (#77)')), 'Format'))
yes('a footer line inside the block is refused', has(rules_of(
    MAIN + '_Generated by [Claude Code](https://claude.ai/code)_\n3. Look again.\n'), 'Footer'))
yes('  one at its very end is cut, as the bot cuts it, and passes', rules_of(
    MAIN + '_Generated by [Claude Code](https://claude.ai/code)_\n') == [])
yes('steps that are not numbered are refused', has(rules_of(
    'Test task for #3: Forge works\nServer: Main\nGo to the forge and make a dagger.\n'), 'Format'))
yes('a Dev step a workflow could do is refused', has(rules_of(
    DEV.replace('Watch the wolf.', 'Read the server log and count the wolves.')), 'Dev test tasks'))
yes('ordinary steps marked Dev are refused (that is Main)', has(rules_of(
    MAIN.replace('Server: Main', 'Server: Dev')), 'Dev test tasks'))
yes('a staff command in a Main test task is refused', has(rules_of(
    MAIN.replace('Make an iron dagger.', 'Type /give iron dagger.')), 'Main test tasks'))
yes('whether the fix is on the main release is never asked before the merge',
    not has(rules_of(MAIN), 'Main test tasks'))

# ---- what only the pull request can get wrong
long_steps = 'Test task for #4: Long one\nServer: Main\n' + '1. Walk.\n' * 300
yes('a Main body past the first post is refused', has(rules_of(long_steps), 'Format: the text is'))
yes('two Main test tasks for one issue are refused', has(rules_of(MAIN + MAIN), 'Duplicates'))
yes('  one Main and one Dev for one issue pass',
    rules_of(MAIN + DEV.replace('#102', '#101')) == [])
yes('a body that also closes the issue is refused', has(rules_of('Closes #101\n\n' + MAIN), 'Closing'))
yes('  as does Fixes and Resolved', has(rules_of('Fixes #101\n' + MAIN), 'Closing')
    and has(rules_of('resolved #101\n' + MAIN), 'Closing'))
yes('  Refs passes', rules_of('Refs #101\n\n' + MAIN) == [])
yes('  closing another issue passes', rules_of('Closes #9\n\n' + MAIN) == [])
# GitHub closes the issue by its full name and by its link as well (#10640).
yes('  and so does closing it by the repository\'s full name, or by its link (#10640)',
    has(rules_of('Closes ThornswoodRP/Thornswood#101\n\n' + MAIN), 'Closing')
    and has(rules_of('Fixes https://github.com/ThornswoodRP/Thornswood/issues/101\n\n' + MAIN), 'Closing'))
yes('  but another repository\'s #101 is not this issue, and closing_words.py refuses that',
    rules_of('Refs #101\nSee o/other#101.\n\n' + MAIN) == [])
yes('  and so does a title or a commit message that closes it (#10640)',
    any(r.startswith('Closing') for _b, rs in pr_tasks.problems(
        'Refs #101\n\n' + MAIN, closing=[('the title', 'Fix #101: doors open')])[0] for r in rs)
    and any(r.startswith('Closing') for _b, rs in pr_tasks.problems(
        'Refs #101\n\n' + MAIN, closing=[('commit abcdefg', 'Doors open\n\nResolves #101')])[0] for r in rs))

# ---- the issue it names
ISSUES = {101: {'number': 101, 'state': 'open'},
          102: {'number': 102, 'state': 'closed'},
          103: {'number': 103, 'state': 'open', 'pull_request': {'url': 'x'}}}
reader = ISSUES.get
yes('an open issue passes', rules_of(MAIN, reader) == [])
yes('a closed issue is refused', has(rules_of(MAIN.replace('#101', '#102'), reader), 'Issue'))
yes('a pull request is refused', has(rules_of(MAIN.replace('#101', '#103'), reader), 'Issue'))
yes('a missing issue is refused', has(rules_of(MAIN.replace('#101', '#104'), reader), 'Issue'))
yes('with no reader the issues are said to be skipped',
    pr_tasks.problems(MAIN, None, bot=bot)[1] == ['issues'])


# ---- main()
def run(body):
    os.environ['PR_BODY'] = body
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = pr_tasks.main([])
    return code, out.getvalue()


code, out = run(MAIN)
yes('main() passes a good body with exit 0', code == 0 and 'PASS  Main test task for issue 101' in out)
yes('  and says it could not read the issues', 'SKIP  whether each issue is open' in out)
code, out = run(MAIN.replace('Server: Main\n', ''))
yes('main() fails a bad body with exit 1 and names the rule', code == 1 and 'FAIL  Main test task for issue 101' in out
    and 'Server: Main' in out)
code, out = run('Closes #9\n')
yes('main() passes a body with no test task', code == 0 and 'nothing to check' in out)

# ---- a test task in another shape (15 Nov: six Bot pull requests wrote one
# that done-on-merge.yml never copied, so their issues never closed)
yes('"## Test task (Dev)" with steps under it is found',
    pr_tasks.loose('Refs #9\n\n## Test task (Dev)\n\nA person on Dev: log in.\n') == [(3, '## Test task (Dev)')])
yes('"Main test task, for two staff:" is found', [n for n, _ in pr_tasks.loose(
    'Refs #9\nMain test task, for two members of staff:\n1. Go.\n')] == [2])
yes('"### Test tasks" over "- [ ] Main:" lines is found', len(pr_tasks.loose(
    '### Test tasks\n- [ ] Main: open the inbox.\n')) == 1)
yes('"Test tasks: none" passes', pr_tasks.loose('Test tasks: none; nobody would notice.\n') == [])
yes('a heading whose next line says none passes', pr_tasks.loose('## Test task\nMain: none. Nothing changes.\n') == [])
yes('"No test task: nobody would notice this fix." passes',
    pr_tasks.loose('No test task: nobody would notice this fix.\n') == [])
yes('prose that names test tasks mid-line passes',
    pr_tasks.loose('- Dev test tasks and findings move to the Dev space.\nThat is the test task below.\n') == [])
yes('a fenced example passes', pr_tasks.loose('```\n## Test task\nsteps\n```\n') == [])
yes('a heading over real blocks passes', pr_tasks.loose('## Test task\n\n' + MAIN) == [])
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '.github',
                       'pull_request_template.md'), encoding='utf-8') as f:
    TEMPLATE = f.read()
yes("the pull request template's own notes, left in, pass", pr_tasks.loose(TEMPLATE) == [])
yes('  a line after a comment keeps its own line number',
    pr_tasks.loose('<!-- a\nb -->\nMain test task:\n1. Go.\n') == [(3, 'Main test task:')])
code, out = run('Refs #9\n\n## Test task (Dev)\n\nA person on Dev: log in.\n')
yes('main() fails a test task in another shape with exit 1 and names the shape', code == 1
    and 'line 3, "## Test task (Dev)"' in out and 'Test task for #N: <title>' in out)
code, out = run('Refs #9\nTest tasks: none; nobody would notice.\n')
yes('main() passes "Test tasks: none"', code == 0)
os.environ.pop('PR_BODY', None)


def run_env():
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = pr_tasks.main([])
    return code, out.getvalue()


# ---- the body read from GitHub, as the workflow runs it
calls = []


def fake_get(token, path):
    calls.append(path)
    if path == 'repos/o/r/pulls/7':
        return {'number': 7, 'body': MAIN}
    if path.startswith('repos/o/r/pulls?state=open'):
        return [{'number': 8, 'body': DEV}] if 'engine-pin%2Fnext' in path else []
    if path.startswith('repos/o/r/issues/'):
        return {'number': int(path.rsplit('/', 1)[1]), 'state': 'open'}
    return None


# ---- known issues in the pull request (#7080)
yes('done-on-merge.yml reads "Known issue for #N" blocks with the pattern pr_tasks.py holds',
    r"'^\s*Known issue for #(\d+)\s*:\s*(.+?)\s*$'" in wf
    and pr_tasks.KNOWN_START.pattern == r'^\s*Known issue for #(\d+)\s*:\s*(.+?)\s*$')
KNOWN = ('Known issue for #201: Stall lists do not open\n'
         'Server: Main\n'
         'What happens: the item list does not open.\n'
         'Where: any market stall.\n'
         'How to avoid it: nothing yet.\n'
         'What is being done: the fix goes out with the next engine update.\n')
kb = pr_tasks.known_blocks(MAIN + KNOWN + '\n## After\nmore\n')
yes('a known issue block is read, and ends at a heading',
    len(kb) == 1 and kb[0]['issue'] == 201 and kb[0]['title'] == 'Stall lists do not open'
    and kb[0]['text'].startswith('Server: Main\nWhat happens') and 'more' not in kb[0]['text'])
yes('  and a test task block ends where a known issue block starts',
    'Stall' not in pr_tasks.blocks(MAIN + KNOWN)[0]['steps'])
yes('  the comment the merge writes is "Known issue: <title>" and the lines under it',
    pr_tasks.known_comment_of(kb[0]).startswith('Known issue: Stall lists do not open\nServer: Main\n'))
yes('"Known issue for #N: unchanged" with nothing under it copies nothing',
    pr_tasks.known_blocks('Known issue for #201: unchanged\n')[0]['unchanged'])
yes('Refs, Closes and lists of issues are all read as named, but not inside a comment',
    pr_tasks.named('Refs #1, #2 and #3\nFixes #4\n<!-- Closes #9 -->') == {1, 2, 3, 4})


def finding(n, state='open', labels=('Main Findings',)):
    return {'number': n, 'state': state, 'labels': [{'name': l} for l in labels]}


ISSUES = {201: finding(201), 202: finding(202), 203: finding(203, labels=('bug',)),
          204: finding(204, state='closed')}


def kp(body, head=''):
    got, _s = pr_tasks.known_problems(body, lambda n: ISSUES.get(n), bot=bot, head_ref=head)
    return got


yes('a good known issue for an open finding passes', all(not r for _w, r in kp('Refs #201\n' + KNOWN)))
bad = kp(KNOWN.replace('nothing yet.', 'see https://example.com'))
yes('  one with a link breaks the bot\'s rule for posts', any(has(r, 'Format') for _w, r in bad))
long_title = kp('Known issue for #201: ' + 'x' * 50 + '\nWhat happens: it.\n')
yes('  and so does a title over 45 characters', any(has(r, 'Format') for _w, r in long_title))
yes('  one for an issue that is no finding is refused, since the bot posts only findings',
    any(has(r, 'Issue') for _w, r in kp(KNOWN.replace('#201', '#203'))))
yes('  and so is one for a closed issue', any(has(r, 'Issue') for _w, r in kp(KNOWN.replace('#201', '#204'))))
miss = kp('Refs #202\n')
yes('an open finding named with no test task and no known issue is refused',
    len(miss) == 1 and has(miss[0][1], 'Known issues'))
yes('  "unchanged" answers it', all(not r for _w, r in kp('Refs #202\nKnown issue for #202: unchanged\n')))
yes('  and so does a test task for it', all(not r for _w, r in kp('Refs #202\n' + MAIN.replace('#101', '#202'))))
yes('  a named issue that is no finding, or closed, needs none', kp('Refs #203, #204\n') == [])
yes('  and the engine pin\'s pull request is not asked', kp('Refs #202\n', head='engine-pin/next') == [])
yes('  nor is anything asked with no issue reader',
    pr_tasks.known_problems('Refs #202\n', None, bot=bot)[0] == [])

real_get = pr_tasks._get
pr_tasks._get = fake_get
try:
    yes('a pull request by number is read from GitHub',
        pr_tasks.pr_body('o/r', 't', number='7') == (MAIN, 'pull request 7'))
    yes('a branch is read through its one open pull request, owner:branch',
        pr_tasks.pr_body('o/r', 't', head_ref='engine-pin/next') == (DEV, 'pull request 8')
        and 'head=o%3Aengine-pin%2Fnext' in calls[-1])
    yes('a branch with no open pull request has nothing to read',
        pr_tasks.pr_body('o/r', 't', head_ref='other')[0] is None)
    os.environ.update({'GITHUB_TOKEN': 't', 'GITHUB_REPOSITORY': 'o/r', 'PR_NUMBER': '7',
                       'PR_BODY': 'Test task for #1: x\n'})
    code, out = run_env()
    yes('main() reads the numbered pull request, not PR_BODY, and its issues',
        code == 0 and 'reading the body of pull request 7' in out and 'SKIP' not in out
        and 'repos/o/r/issues/101' in calls)
    os.environ['PR_NUMBER'] = ''
    os.environ['HEAD_REF'] = 'other'
    code, out = run_env()
    yes('main() passes a branch with no open pull request, and says so',
        code == 0 and 'nothing to check' in out)
finally:
    pr_tasks._get = real_get
    for k in ('GITHUB_TOKEN', 'GITHUB_REPOSITORY', 'PR_NUMBER', 'HEAD_REF', 'PR_BODY'):
        os.environ.pop(k, None)

# Queue refs identify the request, not its actual source branch. Exemption
# context must come from that same PR, never a caller's claimed HEAD_REF.
context_env = ('GITHUB_TOKEN', 'GITHUB_REPOSITORY', 'PR_NUMBER', 'HEAD_REF',
               'PR_BODY', 'GITHUB_EVENT_NAME', 'GITHUB_RUN_ATTEMPT',
               'PR_EVENT_BODY', 'GITHUB_EVENT_PATH')
saved_context_env = {k: os.environ.get(k) for k in context_env}
context_calls = []
context_pr = {'number': 8, 'body': 'Refs #202\n',
              'base': {'repo': {'full_name': 'o/r'}},
              'head': {'ref': 'engine-pin/next', 'repo': {'full_name': 'o/r'}}}


def context_get(token, path):
    context_calls.append(path)
    if '/commits?' in path:
        return []
    if path == 'repos/o/r/pulls/8':
        return context_pr
    if path.startswith('repos/o/r/issues/'):
        return ISSUES.get(int(path.rsplit('/', 1)[1]))
    raise AssertionError('unexpected context read: ' + path)


pr_tasks._get = context_get
try:
    os.environ.update({'GITHUB_TOKEN': 'fixture-token', 'GITHUB_REPOSITORY': 'o/r',
                       'PR_NUMBER': '8', 'HEAD_REF': 'gh-readonly-queue/main/pr-8-' + 'a' * 40,
                       'GITHUB_EVENT_NAME': 'merge_group', 'GITHUB_RUN_ATTEMPT': '1'})
    os.environ.pop('PR_EVENT_BODY', None)
    code, out = run_env()
    yes('merge queue uses the requested PR actual verified engine-pin head',
        code == 0 and 'Known issues:' not in out and context_calls.count('repos/o/r/pulls/8') == 1)

    context_pr['body'] = 'Refs #202\nKnown issue for #202: ' + 'x' * 50 + '\n'
    code, out = run_env()
    yes('verified engine pins still validate explicitly supplied known-issue blocks',
        code == 1 and 'Format' in out)
    context_pr['body'] = 'Refs #202\n'
    context_pr['head']['ref'] = 'ordinary/change'
    os.environ['HEAD_REF'] = 'engine-pin/claimed-by-caller'
    code, out = run_env()
    yes('a caller-supplied engine-pin prefix cannot exempt an ordinary PR',
        code == 1 and 'Known issues:' in out)
    context_pr['head']['ref'] = 'engine-pin/next'
    context_pr['head']['repo']['full_name'] = 'someone/fork'
    code, out = run_env()
    yes('a foreign fork engine-pin branch cannot claim the repository automation exemption',
        code == 1 and 'Known issues:' in out)
    context_pr['head']['repo']['full_name'] = 'o/r'
    context_pr['base']['repo']['full_name'] = 'other/repo'
    code, out = run_env()
    yes('a mismatched base repository cannot supply engine-pin exemption context',
        code == 1 and 'Known issues:' in out)
    context_pr['base']['repo']['full_name'] = 'o/r'
    context_pr['number'] = 9
    code, out = run_env()
    yes('metadata for a different PR cannot exempt the requested number', code == 1)
    context_pr['number'] = 8

    with tempfile.TemporaryDirectory(prefix='tw-pr-head-context-') as owned:
        event_path = os.path.join(owned, 'event.json')
        os.environ.update({'GITHUB_EVENT_NAME': 'pull_request', 'PR_EVENT_BODY': context_pr['body'],
                           'GITHUB_EVENT_PATH': event_path, 'HEAD_REF': '8/merge'})
        with open(event_path, 'w', encoding='utf-8') as f:
            json.dump({'number': 8, 'pull_request': context_pr}, f)
        context_calls.clear()
        code, out = run_env()
        yes('first event uses matching event PR metadata without re-reading its body from GitHub',
            code == 0 and 'reading the body the pull_request event carries' in out
            and 'repos/o/r/pulls/8' not in context_calls)
        os.environ['PR_EVENT_BODY'] = 'Refs #201\n'
        code, out = run_env()
        yes('an event payload for another body cannot exempt caller body text',
            code == 1 and 'Known issues:' in out)
        os.environ['PR_EVENT_BODY'] = context_pr['body']
        os.environ['GITHUB_EVENT_PATH'] = os.path.join(owned, 'absent.json')
        os.environ['HEAD_REF'] = 'engine-pin/claimed-by-caller'
        code, out = run_env()
        yes('missing event provenance cannot turn a caller prefix into an exemption',
            code == 1 and 'Known issues:' in out)
        os.environ['GITHUB_EVENT_PATH'] = event_path
        os.environ['GITHUB_RUN_ATTEMPT'] = '2'
        context_pr['head']['ref'] = 'ordinary/change'
        code, out = run_env()
        yes('reruns use current API PR metadata instead of an old event engine-pin head',
            code == 1 and 'Known issues:' in out and 'repos/o/r/pulls/8' in context_calls)
finally:
    pr_tasks._get = real_get
    for key, value in saved_context_env.items():
        if value is None:
            os.environ.pop(key, None)
        else:
            os.environ[key] = value

# ---- Refs says which (#8144): each open issue the body names with Refs, and
# does not close, has a test task, a "No test task for #N:" line or a "More
# to come on #N:" line.
yes('done-on-merge.yml reads "No test task for #N:" lines with the pattern pr_tasks.py holds',
    r"'(?i)^\s*No test task for #(\d+)\s*:'" in wf
    and pr_tasks.NO_TASK.pattern == r'(?i)^\s*No test task for #(\d+)\s*:')
yes('  and writes the Fixed by and no-task lines Close-ShippedIssues.ps1 closes an issue with',
    "'Fixed by {0} (pull request #{1}).'" in wf and "'No test task: nobody would notice this fix.'" in wf)
REFS_ISSUES = {301: {'number': 301, 'state': 'open'}, 302: {'number': 302, 'state': 'closed'},
               303: {'number': 303, 'state': 'open', 'pull_request': {'url': 'x'}}}


def rp(body, head=''):
    got, _s = pr_tasks.refs_problems(body, lambda n: REFS_ISSUES.get(n), head_ref=head)
    return [r for _w, rs in got for r in rs]


yes('Refs read as named, in lists and with a colon, but not inside a comment or a fence',
    pr_tasks.referenced('Refs: #1, #2 and #3\nrefs #4\n<!-- Refs #9 -->\n```\nRefs #8\n```\n') == {1, 2, 3, 4})
yes('a bare Refs for an open issue is refused, and the rule names the three ways to say it',
    any(r.startswith('Refs: issue 301 is open') and 'No test task for #301' in r
        and 'More to come on #301' in r and 'Test task for #301' in r for r in rp('Refs #301\n')))
yes('  a test task answers it', rp('Refs #301\n' + MAIN.replace('#101', '#301')) == [])
yes('  and so does "No test task for #N:"',
    rp('Refs #301\n\nNo test task for #301: nobody would notice this fix.\n') == [])
yes('  and so does "More to come on #N:"', rp('Refs #301\n\nMore to come on #301: the box step.\n') == [])
yes('  and Closes needs none', rp('Closes #301\n') == [])
yes('  nor does a closed issue or a pull request named with Refs', rp('Refs #302, #303\n') == [])
yes('  a line in an HTML comment or a fenced block answers nothing',
    rp('Refs #301\n<!-- No test task for #301: x -->\n```\nMore to come on #301: y\n```\n') != [])
yes('two of the three for one issue are refused',
    any('say one' in r for r in rp('Refs #301\nNo test task for #301: x.\nMore to come on #301: y\n'))
    and any('say one' in r for r in rp('Refs #301\n' + MAIN.replace('#101', '#301') + '\nNo test task for #301: x.\n')))
yes('a line for an issue the body also closes is refused',
    any('also closes issue 301' in r for r in rp('Closes #301\nNo test task for #301: x.\n')))
yes('  and so is one for an issue closed by its full name, its link or the title (#10640)',
    any('also closes issue 301' in r for r in rp('Refs #301\nFixes ThornswoodRP/Thornswood#301\nNo test task for #301: x.\n'))
    and any('also closes issue 301' in r for r in rp('Refs #301\nCloses https://github.com/ThornswoodRP/Thornswood/issues/301\nNo test task for #301: x.\n'))
    and any('also closes issue 301' in r for _w, rs in pr_tasks.refs_problems(
        'Refs #301\nNo test task for #301: x.\n', lambda n: REFS_ISSUES.get(n),
        closing=[('the title', 'Fixes #301, the seats')])[0] for r in rs))
yes('a line for an issue with no Refs line is refused',
    any('no Refs line' in r for r in rp('No test task for #301: x.\n')))
yes('"No test task" for an issue that closed meanwhile passes: no main release has it left to close (#10511)',
    rp('Refs #302\nNo test task for #302: x.\n') == [])
yes('  but a test task for it is still refused, since the merge would lose it',
    any(r.startswith('Issue: issue 302 is closed') for _b, rs in pr_tasks.problems(
        'Refs #302\n' + MAIN.replace('#101', '#302'), lambda n: REFS_ISSUES.get(n))[0] for r in rs))
yes('  and an open issue beside it still has to say which it is',
    any(r.startswith('Refs: issue 301 is open') for r in rp('Refs #301, #302\nNo test task for #302: x.\n')))
yes('"No test task" for a pull request, or for a number that is no issue, is refused',
    any(r.startswith('Issue') for r in rp('Refs #303\nNo test task for #303: x.\n'))
    and any(r.startswith('Issue') for r in rp('Refs #304\nNo test task for #304: x.\n')))
yes('the engine pin\'s pull request is not asked about a bare Refs', rp('Refs #301\n', head='engine-pin/next') == [])
yes('with no issue reader a bare Refs is said to be skipped',
    pr_tasks.refs_problems('Refs #301\n', None)[1] == ['refs'])

refs_env = ('GITHUB_TOKEN', 'GITHUB_REPOSITORY', 'PR_NUMBER', 'HEAD_REF', 'PR_BODY',
            'GITHUB_EVENT_NAME', 'GITHUB_RUN_ATTEMPT', 'PR_EVENT_BODY', 'GITHUB_EVENT_PATH')
saved_refs_env = {k: os.environ.get(k) for k in refs_env}
refs_pr = {'number': 11, 'body': 'Refs #301\n',
           'base': {'repo': {'full_name': 'o/r'}},
           'head': {'ref': 'some/change', 'repo': {'full_name': 'o/r'}}}


def refs_get(token, path):
    if '/commits?' in path:
        return []
    if path == 'repos/o/r/pulls/11':
        return refs_pr
    if path.startswith('repos/o/r/issues/'):
        return REFS_ISSUES.get(int(path.rsplit('/', 1)[1]))
    raise AssertionError('unexpected read: ' + path)


pr_tasks._get = refs_get
try:
    for k in refs_env:
        os.environ.pop(k, None)
    os.environ.update({'GITHUB_TOKEN': 'fixture-token', 'GITHUB_REPOSITORY': 'o/r', 'PR_NUMBER': '11'})
    code, out = run_env()
    yes('main() fails a bare Refs for an open issue with exit 1 and names the issue',
        code == 1 and 'FAIL  issue 301, which the body names with Refs' in out)
    refs_pr['body'] = 'Refs #301\n\nNo test task for #301: nobody would notice this fix.\n'
    code, out = run_env()
    yes('main() passes it with a "No test task" line, with exit 0',
        code == 0 and 'PASS  what the body says of issue 301' in out)
    REFS_ISSUES[301]['state'] = 'closed'
    code, out = run_env()
    yes('  and still does once the issue has closed by itself while the pull request waited',
        code == 0 and 'PASS  what the body says of issue 301' in out)
    REFS_ISSUES[301]['state'] = 'open'
finally:
    pr_tasks._get = real_get
    for key, value in saved_refs_env.items():
        if value is None:
            os.environ.pop(key, None)
        else:
            os.environ[key] = value

# ---- closing words (Thornswood-Ops #446): a closing word before another
# repository's reference or before a pull request fails the check, in the
# body, the title and, read in the merge queue, each commit.
close_pr = {'number': 12, 'title': 'Seats for the drivers', 'body': 'Refs #301\n\nNo test task for #301: nobody would notice this fix.\n',
            'base': {'repo': {'full_name': 'o/r'}}, 'head': {'ref': 'some/change', 'repo': {'full_name': 'o/r'}}}
close_commits = [{'sha': 'a' * 40, 'commit': {'message': 'Seats for the drivers'}}]
close_calls = []


def close_get(token, path):
    close_calls.append(path)
    if path == 'repos/o/r/pulls/12':
        return close_pr
    if path.startswith('repos/o/r/pulls/12/commits?'):
        return close_commits
    if path == 'repos/o/r/issues/301':
        return {'number': 301, 'state': 'open'}
    if path == 'repos/o/r/issues/302':
        return {'number': 302, 'state': 'open', 'pull_request': {}}
    raise AssertionError('unexpected read: ' + path)


saved_close_env = {k: os.environ.get(k) for k in refs_env}
pr_tasks._get = close_get
try:
    for k in refs_env:
        os.environ.pop(k, None)
    os.environ.update({'GITHUB_TOKEN': 'fixture-token', 'GITHUB_REPOSITORY': 'o/r', 'PR_NUMBER': '12',
                       'GITHUB_EVENT_NAME': 'merge_group'})
    code, out = run_env()
    yes('main() passes a body, title and commits with no closing word, and reads the commits',
        code == 0 and 'PASS  no closing word' in out and any('/commits?' in c for c in close_calls))
    close_pr['body'] = 'Evidence for the fix o/other#8335.\n' + close_pr['body']
    code, out = run_env()
    yes('main() fails a body that closes another repository\'s pull request, with exit 1',
        code == 1 and 'o/other#8335, in another repository' in out)
    close_pr['body'] = close_pr['body'].replace('Evidence for the fix o/other#8335.\n', 'Fixes #302\n')
    code, out = run_env()
    yes('main() fails a body that closes a pull request of its own repository',
        code == 1 and '#302 is a pull request' in out)
    close_pr['body'] = close_pr['body'].replace('Fixes #302\n', '')
    close_commits.append({'sha': 'b' * 40, 'commit': {'message': 'resolves o/other#7'}})
    code, out = run_env()
    yes('main() fails a commit that closes another repository, read in the merge queue',
        code == 1 and 'commit bbbbbbb says "resolves o/other#7"' in out)
    close_commits.pop()
    close_pr['title'] = 'Fix: o/other#9, the seats'
    code, out = run_env()
    yes('main() fails a title that closes another repository', code == 1 and 'the title says' in out)
    # The title GitHub closes #301 by, read in the merge queue (#10640).
    close_pr['title'] = 'Fix #301: the seats'
    code, out = run_env()
    yes('main() fails a "No test task" line for an issue the title closes (#10640)',
        code == 1 and 'also closes issue 301' in out)
    close_pr['title'] = 'Seats for the drivers'
    close_commits.append({'sha': 'c' * 40, 'commit': {'message': 'Seats\n\nCloses o/r#301'}})
    code, out = run_env()
    yes('  and one for an issue a commit closes by its full name, read in the merge queue (#10640)',
        code == 1 and 'also closes issue 301' in out)
    close_commits.pop()
    close_pr['title'] = 'Seats for the drivers'
    with tempfile.TemporaryDirectory(prefix='tw-pr-close-') as owned:
        event_path = os.path.join(owned, 'event.json')
        with open(event_path, 'w', encoding='utf-8') as f:
            json.dump({'number': 12, 'pull_request': dict(close_pr, title='fixes o/other#9')}, f)
        os.environ.update({'GITHUB_EVENT_NAME': 'pull_request', 'GITHUB_RUN_ATTEMPT': '1',
                           'GITHUB_EVENT_PATH': event_path, 'PR_EVENT_BODY': close_pr['body']})
        close_calls.clear()
        code, out = run_env()
        yes('a first pull_request event reads the title from its event and neither the pull request nor its commits (#5900)',
            code == 1 and 'the title says "fixes o/other#9"' in out
            and not any(c.startswith('repos/o/r/pulls/12') for c in close_calls))
finally:
    pr_tasks._get = real_get
    for key, value in saved_close_env.items():
        if value is None:
            os.environ.pop(key, None)
        else:
            os.environ[key] = value

from bot_test_filters import bound_filters, matches_filters

requirements = 'Test filters: area=In-Game | race=Argonian, Khajiit | profession=Any | half=Any | class=Any | hold=The Rift'
task = 'Test task for #1: Check the new look\nServer: Main\n'
steps = '\n1. Check the character.\nWhat should happen: The new look appears.'
results, _ = pr_tasks.problems(task + steps, require_filters=True)
yes('a new task without complete requirements is rejected', any('Add Test filters:' in rule for rule in results[0][1]))
results, _ = pr_tasks.problems(task + requirements + steps, require_filters=True)
yes('the authoring gate accepts all six requirements', not results[0][1])
values = bound_filters(requirements)
yes('a specific character matches unrestricted fields and exact alternatives',
    matches_filters(values, ('in-game', 'khajiit', 'woodworker', '', '', 'the rift')))
yes('Any and a specific hold distinguish restricted tasks',
    not matches_filters(values, ('', 'any', '', '', '', ''))
    and not matches_filters(values, ('', '', '', '', '', 'haafingar')))

# A fork pull request's blocks, checked in the fork as the pin checks them (#9018).
fork_body = ('Release note: Something changed\n- it is changed\n\n'
             'Refs ThornswoodRP/Thornswood#8410\n\n'
             'Test task for Thornswood #8410: Eaten harm lands only once\nServer: Main\n'
             '1. Eat one Imp Stool.\nWhat should happen: health drops once.\n\n'
             '## How you checked it\n\nUnit tests.\n')
blocks = pr_tasks.fork_blocks(fork_body)
yes('a fork block is turned into the shape the pin carries', blocks.startswith('Test task for #8410: Eaten harm lands only once\nServer: Main\n'))
yes('  and ends at the next heading, as the pin ends it', 'How you checked it' not in blocks and 'Release note' not in blocks)
yes('  and ThornswoodRP/Thornswood#N names a block too',
    pr_tasks.fork_blocks('Known issue for ThornswoodRP/Thornswood#5: Thing\nServer: Dev\n').startswith('Known issue for #5: Thing'))
saved_fork_env = {k: os.environ.pop(k, None) for k in ('GITHUB_TOKEN', 'GITHUB_REPOSITORY', 'PR_NUMBER', 'GITHUB_EVENT_NAME')}
try:
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, 'fork.md')

        def fork_run(body):
            with open(path, 'w', encoding='utf-8') as f:
                f.write(body)
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                code = pr_tasks.main(['--file', path, '--fork'])
            return code, out.getvalue()

        code, out = fork_run(fork_body)
        yes('--fork refuses a fork test task with no Test filters line, as the pin would', code == 1 and 'Add Test filters:' in out)
        code, out = fork_run(fork_body.replace('Server: Main\n', 'Server: Main\n' + requirements + '\n'))
        yes('--fork passes it once the line is there', code == 0 and 'PASS  Main test task for issue 8410' in out)
        code, out = fork_run('Release note: none\n\nNo test task for Thornswood #1: nobody would notice.\n')
        yes('--fork passes a fork body with no blocks', code == 0)
finally:
    for key, value in saved_fork_env.items():
        if value is not None:
            os.environ[key] = value

print()
if FAIL:
    print('%d check(s) failed' % len(FAIL))
    sys.exit(1)
print('all passed')
