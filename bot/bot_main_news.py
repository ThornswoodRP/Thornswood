"""What a release's news covers: the builds since the one the dev server ran before, or a Main update's own note."""
import datetime
import json
import re
from urllib.error import HTTPError
from urllib.request import Request, urlopen


API = 'https://api.github.com/repos/ThornswoodRP/Thornswood'
BUILD_TAG = re.compile(r'build-1\.3\.([0-9]{1,5})\Z')
COMMIT = re.compile(r'[0-9a-f]{40}\Z')
# A hotfix's Release (hotfix.yml, #9810): the build Main ran plus one fix, on
# no line of main's own builds. Its title names the build it stands on.
HOTFIX_NAME = re.compile(r'Hotfix (build-1\.3\.[0-9]{1,5}) on (build-1\.3\.[0-9]{1,5})\Z')
PAGE_SIZE = 100
DEPLOYMENT_PAGES = 10
STATUS_PAGES = 3
COMPARE_PAGES = 10
BUILD_LIMIT = 100


def hotfix_of(release):
    """The build a hotfix's Release stands on, '' for any other Release."""
    m = HOTFIX_NAME.match(str(release.get('name') or ''))
    return m[2] if m and m[1] == release.get('tag_name') else ''


def _time(value):
    if isinstance(value, str):
        try:
            parsed = datetime.datetime.fromisoformat(value)
            if parsed.tzinfo is not None:
                return parsed
        except ValueError as error:
            raise RuntimeError('invalid deployment timestamp') from error
    raise RuntimeError('invalid deployment timestamp')


def _pages(get, path, limit):
    separator = '&' if '?' in path else '?'
    for page in range(1, limit + 1):
        rows = get(f'{API}{path}{separator}per_page={PAGE_SIZE}&page={page}')
        if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
            raise RuntimeError('invalid GitHub deployment response')
        yield from rows
        if len(rows) < PAGE_SIZE:
            return
    raise RuntimeError('GitHub deployment lookup exceeded its page limit')


def _successful_at(get, deployment_id, at):
    path = f'/deployments/{deployment_id}/statuses'
    for status in _pages(get, path, STATUS_PAGES):
        if status.get('state') == 'success':
            stamp = _time(status.get('created_at'))
            if stamp <= at:
                return stamp
    return None


def _deployed(get, environment, tag, commit, at):
    current = None
    path = f'/deployments?environment={environment}&task=deploy'
    for row in _pages(get, path, DEPLOYMENT_PAGES):
        payload = row.get('payload')
        if not isinstance(payload, dict):
            continue
        build = payload.get('release')
        if not isinstance(build, str) or not BUILD_TAG.fullmatch(build):
            continue
        if row.get('environment') != environment or row.get('task') != 'deploy':
            continue
        sha = row.get('sha')
        number = row.get('id')
        if not isinstance(sha, str) or not COMMIT.fullmatch(sha) or type(number) is not int:
            raise RuntimeError('invalid deployment commit or id')
        if _time(row.get('created_at')) > at:
            continue
        if current is None and (build != tag or sha != commit):
            continue
        success = _successful_at(get, number, current or at)
        if success is None:
            continue
        if current is None:
            current = success
        else:
            return build, sha
    if current is None:
        raise RuntimeError(f'no matching successful {environment} deployment for the news receipt')
    return None, None


def _comparison(get, base, target):
    path = f'{API}/compare/{base}...{target}?per_page={PAGE_SIZE}&page='
    first = get(path + '1')
    status = first.get('status')
    if status in ('behind', 'identical'):
        return None
    if status != 'ahead':
        raise RuntimeError(f'deployment comparison does not hold the previous commit ({status})')
    count = first.get('ahead_by')
    if type(count) is not int or not 0 < count <= PAGE_SIZE * COMPARE_PAGES:
        raise RuntimeError('deployment comparison exceeded its commit limit')
    shas = set()
    for page in range(1, (count - 1) // PAGE_SIZE + 2):
        result = first if page == 1 else get(path + str(page))
        rows = result.get('commits')
        expected = min(PAGE_SIZE, count - (page - 1) * PAGE_SIZE)
        if (result.get('status') != status or result.get('ahead_by') != count
                or not isinstance(rows, list) or len(rows) != expected):
            raise RuntimeError('incomplete GitHub deployment comparison')
        for row in rows:
            sha = row.get('sha')
            if not isinstance(sha, str) or not COMMIT.fullmatch(sha) or sha in shas:
                raise RuntimeError('invalid commit in GitHub deployment comparison')
            shas.add(sha)
    if target not in shas:
        raise RuntimeError('target missing from GitHub deployment comparison')
    return shas


def _release(get, tag):
    try:
        release = get(f'{API}/releases/tags/{tag}')
    except HTTPError as exc:
        if exc.code == 404:
            return None
        raise
    if not isinstance(release, dict) or release.get('tag_name') != tag:
        raise RuntimeError('invalid GitHub build release response')
    if release.get('draft') or not release.get('published_at') or not release.get('immutable'):
        return None
    return release


def _release_commit(get, release):
    sha = release.get('target_commitish')
    if isinstance(sha, str) and COMMIT.fullmatch(sha):
        return sha
    tag = release['tag_name']
    obj = get(f'{API}/git/ref/tags/{tag}').get('object', {})
    for _ in range(5):
        sha = obj.get('sha')
        if not isinstance(sha, str) or not COMMIT.fullmatch(sha):
            break
        if obj.get('type') == 'commit':
            return sha
        if obj.get('type') != 'tag':
            break
        obj = get(f'{API}/git/tags/{sha}').get('object', {})
    raise RuntimeError(f'could not resolve the commit of {tag}')


def _note(release):
    return {key: release.get(key) or '' for key in ('tag_name', 'body', 'html_url')}


def _public_deployment_get(url):
    # Deployments are public. The bot's installation need not have
    # Deployments read permission to resolve their receipts.
    request = Request(url, headers={'Accept': 'application/vnd.github+json',
                                    'User-Agent': 'thornswood-bot',
                                    'X-GitHub-Api-Version': '2022-11-28'})
    with urlopen(request, timeout=20) as response:
        return json.load(response)


def main_note(doc, get=None):
    """The Release that is the news of the Main update doc says: everything
    the live server got since the update before, as one note, made by
    scripts/release/New-MainNews.ps1 once Main runs the build (#10489).
    Raises while it is not there, so the post waits for it.
    """
    if get is None:
        from bot_github import _github_get
        get = _github_get
    build = BUILD_TAG.fullmatch(str(doc.get('tag') or ''))
    if not build:
        raise RuntimeError('invalid build tag')
    release = _release(get, 'main-news-1.3.' + build[1])
    if release is None:
        raise RuntimeError(f'the news of Main on {build[0]} is not written yet')
    return dict(_note(release), name=release.get('name') or '')


def release_range(doc, get=None):
    """Return the tag the dev server ran before doc's and the immutable build
    notes since, oldest first.

    An unproven lookup raises so the caller can retry without recording news.
    The first deployment or a rollback supplies just the destination's notes.
    """
    get_deployments = get
    if get is None:
        from bot_github import _github_get
        get = _github_get
        get_deployments = _public_deployment_get
    tag = doc.get('tag')
    commit = doc.get('commit')
    if not isinstance(tag, str) or not BUILD_TAG.fullmatch(tag):
        raise RuntimeError('invalid build tag')
    if not isinstance(commit, str) or not COMMIT.fullmatch(commit):
        raise RuntimeError('invalid build commit')
    previous, base = _deployed(get_deployments, 'Dev', tag, commit, _time(doc.get('deployedUtc')))
    target = _release(get, tag)
    if target is None or _release_commit(get, target) != commit:
        raise RuntimeError('the published build does not match the receipt commit')
    shas = _comparison(get, base, commit) if base else None
    releases = []
    if shas is not None:
        first = int(BUILD_TAG.fullmatch(previous)[1])
        last = int(BUILD_TAG.fullmatch(tag)[1])
        if not 0 < last - first <= BUILD_LIMIT:
            raise RuntimeError('the deployment exceeded its build tag range')
        for number in range(first + 1, last):
            release = _release(get, f'build-1.3.{number}')
            if release and _release_commit(get, release) in shas:
                releases.append(_note(release))
    releases.append(_note(target))
    kind = 'first' if base is None else 'rollback' if shas is None else 'forward'
    return {'previous': previous, 'releases': releases, 'kind': kind}
