"""
closing_words.py

Refuses a merge whose words would close another pull request, or anything in
another repository (Thornswood-Ops #446).

WHY. GitHub reads a closing word (close, closes, closed, fix, fixes, fixed,
resolve, resolves, resolved) followed by a reference in a merged pull
request's title, body and commit messages, and closes what it names, as
whoever merged, in any repository the merger may write to, and a pull
request as well as an issue. English uses "fix" as a noun, so an evidence
pull request in Thornswood-Ops that spoke of "the fork fix
ThornswoodRP/skymp#199" closed skymp #199 unmerged the second it merged
(26 Nov 2026), "the fork fix ThornswoodRP/skymp#237" did the same to skymp
#237 (30 Nov), and "fix ThornswoodRP/Thornswood#8335" closed Thornswood #8335
(7 Dec). A note saying "write Refs" held none of them.

WHAT IS REFUSED. A closing word straight before (after an optional colon,
spaces and an opening bracket):
  - a reference to another repository: owner/name#N, or a link
    https://github.com/owner/name/issues/N or .../pull/N;
  - #N, or this repository's own name#N or link, when N is a pull request.
A closing word before an issue of this repository is how a pull request
closes its own issue, and stays allowed; the test task and Refs rules in
pr_tasks.py say when a pull request may do that. Elsewhere, say "Refs" or
put no closing word before the reference.

WHERE IT RUNS.
  - In ThornswoodRP/Thornswood, pr_tasks.py runs it inside "Test tasks in
    the pull request", which main's ruleset requires on the pull request and
    in the merge queue, so GitHub lands nothing that breaks it.
  - Thornswood-Ops is private on GitHub Free, which keeps no rulesets, no
    required checks and no drafts there, so nothing on GitHub can refuse a
    merge. Its pull requests are merged over the API by the cloud thread that
    opened them, and by Bramble through tw-git (TWHermesAgents #262 refuses
    those). A cloud session runs scripts/dev/cloud-bin/gh as its gh
    (Setup-CloudSession.sh puts it first on PATH), and that runs this before
    any merge call, so the call never reaches GitHub when it fails.

    python3 bot/closing_words.py --repo owner/name --pr N [--gh path]
        reads the pull request's title, body and commit messages through gh
        and exits 1 with a line for each closing word it refuses
    python3 bot/closing_words.py --repo owner/name --file body.md
        the words in a file; each #N is asked of GitHub through gh

It uses only Python's own library. bot/tests/test-446-closing-words.py holds
it.
"""
import json
import re
import subprocess
import sys

# GitHub's closing keywords before a reference, the way it reads them: an
# optional colon, then spaces, then #N, owner/name#N or the link. An opening
# bracket is let through too ("fixes [#12](...)"), so a reference written as a
# link is held the same way. TWHermesAgents' thornswood_guard/github.py reads
# the same words.
CLOSES = re.compile(
    r'\b(close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b:?[ \t]+\[?'
    r'(?:https://github\.com/([\w.-]+/[\w.-]+)/(?:issues|pull)/|([\w.-]+/[\w.-]+)?#)([1-9][0-9]*)\b',
    re.IGNORECASE)


def closing_refs(text, repo):
    """(repository, number, the words) for each closing word in text, in order.
       A bare #N is in repo."""
    out = []
    for m in CLOSES.finditer(str(text or '')):
        where = m.group(2) or m.group(3) or repo
        out.append((where, int(m.group(4)), m.group(0)))
    return out


def problems(texts, repo, is_pull):
    """One line for each closing word in texts that the merge must not act on.
       texts is a list of (where it is, the text). is_pull(n) says whether #n
       of repo is a pull request; it is asked only of numbers a closing word
       names in repo, and raises when it cannot say."""
    out = []
    seen = set()
    for place, text in texts:
        for where, n, said in closing_refs(text, repo):
            key = (place, where.lower(), n)
            if key in seen:
                continue
            seen.add(key)
            if where.lower() != repo.lower():
                out.append('%s says "%s": the merge would close %s#%d, in another repository, as '
                           'whoever merges. Write "Refs %s#%d", or put no closing word before it.'
                           % (place, said, where, n, where, n))
            elif is_pull(n):
                out.append('%s says "%s": #%d is a pull request, and the merge would close it '
                           'unmerged, as whoever merges. Write "Refs #%d", or put no closing word '
                           'before it.' % (place, said, n, n))
    return out


def _gh(gh, path):
    """GET path through gh; None when GitHub says 404."""
    r = subprocess.run([gh, 'api', path], capture_output=True, text=True)
    if r.returncode != 0:
        if 'HTTP 404' in (r.stderr or ''):
            return None
        raise RuntimeError('gh api %s failed: %s' % (path, (r.stderr or r.stdout).strip()[:300]))
    return json.loads(r.stdout or 'null')


def gh_is_pull(gh, repo):
    def is_pull(n):
        got = _gh(gh, 'repos/%s/issues/%d' % (repo, n))
        return isinstance(got, dict) and 'pull_request' in got
    return is_pull


def pr_texts(gh, repo, number):
    """The title, body and commit messages of a pull request: every text GitHub
       reads closing words in when it merges. A squash merge here writes the
       title and the commit messages into its commit."""
    pr = _gh(gh, 'repos/%s/pulls/%d' % (repo, number))
    if pr is None:
        raise RuntimeError('there is no pull request %s#%d' % (repo, number))
    texts = [('its title', str(pr.get('title') or '')), ('its body', str(pr.get('body') or ''))]
    # GitHub answers 100 commits a page, so a pull request with more (a long
    # one that took main in often) is read page by page; and when the pages
    # hold fewer than the pull request says it has (GitHub lists 250 at
    # most), not every text was read, so it is not called clean.
    commits = []
    for page in range(1, 4):
        got = _gh(gh, 'repos/%s/pulls/%d/commits?per_page=100&page=%d' % (repo, number, page)) or []
        commits.extend(got)
        if len(got) < 100:
            break
    if len(commits) < int(pr.get('commits') or 0):
        raise RuntimeError('only %d of the %d commits of %s#%d could be read' % (len(commits), int(pr.get('commits')), repo, number))
    for c in commits:
        texts.append(('commit %s' % str(c.get('sha') or '')[:7],
                      str((c.get('commit') or {}).get('message') or '')))
    return texts


def main(argv):
    def arg(name):
        return argv[argv.index(name) + 1] if name in argv and argv.index(name) + 1 < len(argv) else ''
    repo, gh = arg('--repo'), arg('--gh') or 'gh'
    if not re.fullmatch(r'[\w.-]+/[\w.-]+', repo or ''):
        print('closing_words.py: --repo owner/name is needed')
        return 2
    try:
        if arg('--pr'):
            number = int(arg('--pr'))
            texts = pr_texts(gh, repo, number)
            what = '%s#%d' % (repo, number)
        elif arg('--file'):
            with open(arg('--file'), encoding='utf-8-sig') as f:
                texts = [('the file', f.read())]
            what = arg('--file')
        else:
            print('closing_words.py: --pr N or --file path is needed')
            return 2
        found = problems(texts, repo, gh_is_pull(gh, repo))
    except (RuntimeError, OSError, ValueError) as e:
        print('FAIL  the closing words could not be checked, so nothing was let through: %s' % e)
        return 1
    for line in found:
        print('FAIL  ' + line)
    if found:
        return 1
    print('PASS  no closing word in %s names another repository or a pull request' % what)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
