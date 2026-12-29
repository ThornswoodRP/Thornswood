"""
test-446-closing-words.py

A closing word before another repository's reference, or before a pull
request, is refused before the merge (Thornswood-Ops #446): bot/closing_words.py,
and scripts/dev/cloud-bin/gh, which runs it before a cloud session's merge
call.

It holds:
  - the words GitHub closes with are found in every form an Ops pull request
    used ("the fork fix ThornswoodRP/skymp#199", "Fix: owner/name#N",
    "fix owner/name#N"), and in #N, owner/name#N, a link and a bracketed
    link; "Refs", "fixed in #N", "hotfix #N" and a bare reference are not;
  - another repository's reference is refused, this repository's pull request
    is refused, this repository's issue passes, each said once per place;
  - closing_words.py --pr reads the title, the body and every commit through
    gh, every page of 100 of them, exits 1 naming each, 0 when clean, and 1
    when gh cannot read, or the pages hold fewer commits than the pull
    request has;
  - the gh stand-in: a merge call (PUT, or a field) is checked first and
    never reaches gh when refused; a clean one, a GET of the same path and
    any other gh command go straight through; {owner}/{repo} is read from
    GH_REPO; the session setup puts the folder first on PATH once.
  - the gh stand-in turns auto-merge on only once a run its last push
    started is on the head commit (#10632): refused with that reason when
    none is, or when the pull request cannot be read; sent when one is;
    turning it off goes straight through.

Offline: a stand-in gh answers from fixtures. The shell half needs bash and
is skipped on Windows, where no cloud session runs.
"""
import os
import sys
# bot\, the folder above: the bot's tests sit in bot\tests (#5341).
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import json  # noqa: E402
import shutil  # noqa: E402
import stat  # noqa: E402
import subprocess  # noqa: E402
import tempfile  # noqa: E402

import closing_words  # noqa: E402

ROOT = os.path.dirname(HERE)

FAIL = []


def yes(what, ok):
    print(('PASS  ' if ok else 'FAIL  ') + what)
    if not ok:
        FAIL.append(what)


def refs(text, repo='ThornswoodRP/Thornswood-Ops'):
    return [(w, n) for w, n, _ in closing_words.closing_refs(text, repo)]


# ---- the words
yes('"the fork fix ThornswoodRP/skymp#199" closes skymp #199 (Ops #445)',
    refs('Evidence for the fork fix ThornswoodRP/skymp#199.') == [('ThornswoodRP/skymp', 199)])
yes('"Fix: ThornswoodRP/Thornswood#8218" closes it (Ops #928)',
    refs('the SYSTEM profile. Fix: ThornswoodRP/Thornswood#8218.') == [('ThornswoodRP/Thornswood', 8218)])
yes('"fix ThornswoodRP/Thornswood#8335" closes it (Ops #963)',
    refs('Evidence for the fix ThornswoodRP/Thornswood#8335') == [('ThornswoodRP/Thornswood', 8335)])
yes('#N, a link to an issue or a pull request, and a bracketed link are read',
    refs('Closes #12\nresolves https://github.com/o/r/pull/5\nFIXED https://github.com/o/r/issues/6\n'
         'fixes [#7](https://github.com/x/y/pull/7)')
    == [('ThornswoodRP/Thornswood-Ops', 12), ('o/r', 5), ('o/r', 6), ('ThornswoodRP/Thornswood-Ops', 7)])
yes('"Refs", "fixed in #N", "hotfix #N", "prefix" and a bare reference close nothing',
    refs('Refs #3\nfixed in #4\nhotfix #5\nprefix #6\nThornswoodRP/skymp#7\n#8') == [])

# ---- what is refused
pulls = {5, 9}
asked = []


def is_pull(n):
    asked.append(n)
    return n in pulls


got = closing_words.problems([('its body', 'Closes #4\nfixes #5\nthe fix ThornswoodRP/skymp#199\nfix ThornswoodRP/skymp#199'),
                              ('commit abc1234', 'Fix: #9')], 'ThornswoodRP/Thornswood-Ops', is_pull)
yes('another repository\'s reference is refused once, and says to write Refs',
    sum('ThornswoodRP/skymp#199' in g for g in got) == 1
    and any('Refs ThornswoodRP/skymp#199' in g for g in got))
yes('a pull request of this repository is refused, in the body and in a commit',
    any(g.startswith('its body says "fixes #5"') for g in got)
    and any(g.startswith('commit abc1234 says "Fix: #9"') for g in got))
yes('an issue of this repository passes, and only this repository\'s numbers are asked',
    not any('#4' in g for g in got) and sorted(asked) == [4, 5, 9] and len(got) == 3)
yes('this repository named in full is this repository',
    closing_words.problems([('t', 'Closes ThornswoodRP/Thornswood-Ops#4')],
                           'ThornswoodRP/Thornswood-Ops', lambda n: False) == [])

# ---- a stand-in gh, the shell's and closing_words.py --pr's
tmp = tempfile.mkdtemp(prefix='test-446-')
fake_dir = os.path.join(tmp, 'fake')
os.makedirs(fake_dir)
log = os.path.join(tmp, 'calls.log')
fixtures = os.path.join(tmp, 'fixtures.json')
FAKE = r'''#!/usr/bin/env python3
import json, os, sys
with open(os.environ['FAKE_GH_LOG'], 'a') as f:
    f.write(json.dumps(sys.argv[1:]) + '\n')
answers = json.load(open(os.environ['FAKE_GH_FIXTURES']))
args = sys.argv[1:]
if args[:1] == ['api']:
    path = [a for a in args[1:] if not a.startswith('-')][0]
    if path in answers:
        print(json.dumps(answers[path]))
        sys.exit(0)
    if path.endswith('/merge'):
        print('{"merged": true}')
        sys.exit(0)
    if path.endswith('/ccr/auto_merge'):
        print('{"enabled": true}')
        sys.exit(0)
    sys.stderr.write('gh: Not Found (HTTP 404)\n')
    sys.exit(1)
print('other gh command')
'''
fake = os.path.join(fake_dir, 'gh')
with open(fake, 'w', newline='\n') as f:
    f.write(FAKE)
os.chmod(fake, os.stat(fake).st_mode | stat.S_IEXEC | stat.S_IXGRP | stat.S_IXOTH)


def pr(title, body, *messages):
    return {'pr': {'number': 1, 'title': title, 'body': body, 'commits': len(messages)},
            'commits': [{'sha': '%07d' % i + 'f' * 33, 'commit': {'message': m}} for i, m in enumerate(messages)]}


CASES = {
    1: pr('Evidence for the seats', 'Evidence for the fix o/other#8335', 'issues/1: the seats'),
    2: pr('Evidence for the seats', 'Refs o/other#8335', 'issues/2: the seats (Refs o/other#8335)'),
    3: pr('Fix #4 and the rest', 'Refs #4', 'fixes #5'),
}
answers = {}
for n, c in CASES.items():
    answers['repos/o/r/pulls/%d' % n] = c['pr']
    answers['repos/o/r/pulls/%d/commits?per_page=100' % n] = c['commits'][:100]
    for page in range(1, 4):
        answers['repos/o/r/pulls/%d/commits?per_page=100&page=%d' % (n, page)] = c['commits'][(page - 1) * 100:page * 100]
# A pull request of 101 commits, whose last is past GitHub's first page of
# 100; and 10, whose count says one more than any page holds.
c = pr('Many merges', 'Refs #4', *(['Merge main'] * 100 + ['fixes #5']))
answers['repos/o/r/pulls/9'] = c['pr']
answers['repos/o/r/pulls/9/commits?per_page=100'] = c['commits'][:100]
answers['repos/o/r/pulls/9/commits?per_page=100&page=1'] = c['commits'][:100]
answers['repos/o/r/pulls/9/commits?per_page=100&page=2'] = c['commits'][100:]
answers['repos/o/r/pulls/10'] = dict(c['pr'], commits=102)
answers['repos/o/r/pulls/10/commits?per_page=100'] = c['commits'][:100]
answers['repos/o/r/pulls/10/commits?per_page=100&page=1'] = c['commits'][:100]
answers['repos/o/r/pulls/10/commits?per_page=100&page=2'] = c['commits'][100:]
answers['repos/o/r/pulls/10/commits?per_page=100&page=3'] = []
answers['repos/o/r/issues/4'] = {'number': 4}
answers['repos/o/r/issues/5'] = {'number': 5, 'pull_request': {}}
# Auto-merge (#10632): 7's head has a run its push started, 8's has none yet.
answers['repos/o/r/pulls/7'] = {'number': 7, 'head': {'sha': 'a' * 40}}
answers['repos/o/r/pulls/8'] = {'number': 8, 'head': {'sha': 'b' * 40}}
answers['repos/o/r/actions/runs?head_sha=%s&event=pull_request&per_page=1' % ('a' * 40)] = {'total_count': 3}
answers['repos/o/r/actions/runs?head_sha=%s&event=pull_request&per_page=1' % ('b' * 40)] = {'total_count': 0}
with open(fixtures, 'w') as f:
    json.dump(answers, f)
env = dict(os.environ, FAKE_GH_LOG=log, FAKE_GH_FIXTURES=fixtures)


def calls():
    if not os.path.exists(log):
        return []
    with open(log) as f:
        return [json.loads(x) for x in f if x.strip()]


def run(args, **kw):
    if os.path.exists(log):
        os.remove(log)
    r = subprocess.run(args, capture_output=True, text=True, env=kw.get('env', env), cwd=kw.get('cwd', tmp))
    return r.returncode, r.stdout + r.stderr


py = [sys.executable, '-I', os.path.join(HERE, 'closing_words.py'), '--repo', 'o/r', '--gh', fake]
if os.name == 'nt':
    print('SKIP  closing_words.py --pr and the gh stand-in: the stand-in gh is a script with a #! line, which Windows does not run')
else:
    code, out = run(py + ['--pr', '1'])
    yes('--pr refuses another repository named in the body, with exit 1',
        code == 1 and 'o/other#8335' in out and 'its body' in out)
    code, out = run(py + ['--pr', '2'])
    yes('--pr passes Refs in the body and in a commit, with exit 0', code == 0 and out.startswith('PASS'))
    code, out = run(py + ['--pr', '3'])
    yes('--pr reads the title and the commits: an issue in the title passes, a pull request in a commit is refused',
        code == 1 and 'commit 0000000' in out and '#5 is a pull request' in out and 'the title' not in out
        and ['api', 'repos/o/r/issues/4'] in calls())
    code, out = run(py + ['--pr', '6'])
    yes('--pr fails closed when gh cannot read the pull request', code == 1 and 'could not be checked' in out)
    code, out = run(py + ['--pr', '9'])
    yes('--pr reads every page of commits: a pull request in the 101st is refused',
        code == 1 and 'commit 0000100' in out and '#5 is a pull request' in out)
    code, out = run(py + ['--pr', '10'])
    yes('--pr fails closed when the pages hold fewer commits than the pull request has',
        code == 1 and 'could not be checked' in out)

    bash = shutil.which('bash')
    shim = os.path.join(ROOT, 'scripts', 'dev', 'cloud-bin')
    if not bash:
        print('SKIP  the gh stand-in: no bash here')
    else:
        shenv = dict(env, PATH=shim + os.pathsep + fake_dir + os.pathsep + os.environ.get('PATH', ''))
        shenv.pop('GH_REPO', None)
        code, out = run(['gh', 'api', '-X', 'PUT', 'repos/o/r/pulls/1/merge', '-f', 'merge_method=squash'], env=shenv)
        yes('a merge call whose body closes another repository is stopped, and never reaches gh',
            code == 1 and 'was not merged' in out and ['api', 'repos/o/r/pulls/1'] in calls()
            and not any(a.endswith('/merge') for c in calls() for a in c))
        code, out = run(['gh', 'api', '--method=PUT', '/repos/o/r/pulls/2/merge'], env=shenv)
        yes('a clean merge call is checked, then sent', code == 0 and ['api', '--method=PUT', '/repos/o/r/pulls/2/merge'] in calls()
            and ['api', 'repos/o/r/pulls/2'] in calls())
        code, out = run(['gh', 'api', 'repos/o/r/pulls/1/merge', '-F', 'sha=abc'], env=shenv)
        yes('a field makes it a POST, and it is checked', code == 1 and 'was not merged' in out)
        code, out = run(['gh', 'api', 'repos/o/r/pulls/1/merge'], env=shenv)
        yes('a GET of the merge path is not checked', code == 0 and ['api', 'repos/o/r/pulls/1'] not in calls())
        code, out = run(['gh', 'pr', 'view', '1'], env=shenv)
        yes('any other gh command goes straight through', code == 0 and 'other gh command' in out and calls() == [['pr', 'view', '1']])
        code, out = run(['gh', 'api', '-XPUT', 'repos/{owner}/{repo}/pulls/1/merge'], env=dict(shenv, GH_REPO='o/r'))
        yes('{owner}/{repo} is read from GH_REPO, and the merge is stopped', code == 1 and 'o/r#1 was not merged' in out)
        code, out = run(['gh', 'api', '-X', 'PUT', 'repos/{owner}/{repo}/pulls/2/merge'], env=shenv)
        yes('a merge call with no repository to read is not sent', code == 1 and 'no repository could be read' in out
            and calls() == [])

        put = ['gh', 'api', '--method=PUT', 'repos/o/r/pulls/8/ccr/auto_merge', '-fmerge_method=squash']
        code, out = run(put, env=shenv)
        yes('auto-merge on a head commit no push check has started on is refused with that reason, and never reaches gh (#10632)',
            code == 1 and 'no check its last push starts has begun on bbbbbbbbbbbb' in out
            and not any(a.endswith('/ccr/auto_merge') for c in calls() for a in c))
        put[3] = 'repos/o/r/pulls/7/ccr/auto_merge'
        code, out = run(put, env=shenv)
        yes('auto-merge on a head commit whose push checks have begun is sent',
            code == 0 and put[1:] in calls()
            and ['api', 'repos/o/r/actions/runs?head_sha=%s&event=pull_request&per_page=1' % ('a' * 40)] in calls())
        code, out = run(['gh', 'api', '--method=DELETE', 'repos/o/r/pulls/8/ccr/auto_merge'], env=shenv)
        yes('turning auto-merge off goes straight through', code == 0 and len(calls()) == 1)
        code, out = run(['gh', 'api', '-X', 'PUT', 'repos/o/r/pulls/9/ccr/auto_merge'], env=shenv)
        yes('auto-merge is not turned on when the pull request cannot be read', code == 1 and 'could not be read' in out
            and not any(a.endswith('/ccr/auto_merge') for c in calls() for a in c))

        envfile = os.path.join(tmp, 'session.env')
        setup = os.path.join(ROOT, 'scripts', 'dev', 'Setup-CloudSession.sh')
        with open(setup, encoding='utf-8') as f:
            text = f.read()
        start = text.index('# The merge guard (Thornswood-Ops #446)')
        block = text[start:text.index('# The pre-push hook (#5291)')]
        r = subprocess.run([bash, '-c', 'set -euo pipefail; register=0; repo="$1"\n' + block, 'x', ROOT],
                           capture_output=True, text=True, env=dict(os.environ, CLAUDE_ENV_FILE=envfile))
        r2 = subprocess.run([bash, '-c', 'source "$1"; source "$1"; printf "%s" "$PATH"', 'x', envfile],
                            capture_output=True, text=True, env=dict(os.environ, PATH='/usr/bin:/bin'))
        parts = r2.stdout.split(':')
        yes('the session setup puts cloud-bin first on PATH, once however often it is read',
            r.returncode == 0 and parts[:1] == [shim] and parts.count(shim) == 1)
shutil.rmtree(tmp, ignore_errors=True)

if FAIL:
    print('\n%d check(s) failed' % len(FAIL))
    sys.exit(1)
print('\nevery check passed')
