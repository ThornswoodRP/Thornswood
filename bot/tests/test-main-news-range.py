"""Read the builds since the one a server ran before, with a small stand-in for GitHub."""
import os
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401
from urllib.error import HTTPError
from bot_main_news import release_range


BASE = '1' * 40
TARGET = 'f' * 40
OTHER = 'e' * 40
REPO = '/repos/ThornswoodRP/Thornswood'
BASE_TAG = 'build-1.3.150'
TARGET_TAG = 'build-1.3.171'
DOC = {'environment': 'main', 'tag': TARGET_TAG, 'commit': TARGET, 'deployedUtc': '2026-12-05T07:22:23Z'}
PARENT = '2026-11-30T00:10:00Z'
NOW = '2026-12-05T07:22:22Z'


def promotion(identifier, tag, sha, created='2026-12-04T02:00:00Z'):
    return {'id': identifier, 'sha': sha, 'created_at': created,
            'environment': 'Main', 'task': 'deploy', 'payload': {'release': tag}}


def receipt(state, when):
    return {'state': state, 'created_at': when}


def released(tag, sha, **changes):
    row = {'tag_name': tag, 'target_commitish': sha, 'immutable': True, 'draft': False,
           'published_at': '2026-12-04T12:00:00Z', 'body': 'notes ' + tag,
           'html_url': 'https://github.com/ThornswoodRP/Thornswood/releases/tag/' + tag}
    row.update(changes)
    return row


class GitHub:
    def __init__(self):
        self.commits = ['%040x' % (300 + index) for index in range(284)] + [TARGET]
        self.promotions = [
            promotion(14, TARGET_TAG, TARGET, '2026-12-05T07:23:00Z'),
            {'id': 13, 'created_at': NOW, 'payload': {}},
            promotion(12, TARGET_TAG, OTHER),
            promotion(11, TARGET_TAG, TARGET),
            promotion(10, 'build-1.3.168', OTHER),
            promotion(9, BASE_TAG, BASE, '2026-11-29T23:52:26Z'),
        ]
        self.statuses = {11: [receipt('success', NOW)], 10: [receipt('failure', NOW)],
                         9: [receipt('success', PARENT)]}
        self.releases = {
            'build-1.3.151': released('build-1.3.151', self.commits[0]),
            'build-1.3.159': released('build-1.3.159', 'main'),
            'build-1.3.160': released('build-1.3.160', OTHER),
            'build-1.3.161': released('build-1.3.161', self.commits[101], immutable=False),
            'build-1.3.163': released('build-1.3.163', self.commits[120], draft=True),
            'build-1.3.170': released('build-1.3.170', self.commits[272]),
            TARGET_TAG: released(TARGET_TAG, TARGET),
        }
        self.comparison = 'ahead'
        self.calls = []
        self.truncate = False
        self.status_errors = set()

    def get(self, url):
        key = url.split(REPO, 1)[1]
        self.calls.append(key)
        if key.startswith('/deployments?'):
            return self.promotions if key.endswith('page=1') else []
        if '/statuses?' in key:
            identifier = int(key.split('/')[2])
            if identifier in self.status_errors:
                raise RuntimeError('GitHub request failed')
            return self.statuses[identifier] if key.endswith('page=1') else []
        if key.startswith('/compare/'):
            page = int(key.rsplit('=', 1)[1])
            values = self.commits[(page - 1) * 100:page * 100]
            if self.truncate and page == 3:
                values = []
            return {'status': self.comparison, 'ahead_by': len(self.commits),
                    'total_commits': len(self.commits), 'commits': [{'sha': sha} for sha in values]}
        if key.startswith('/git/ref/tags/build-1.3.159'):
            return {'object': {'type': 'tag', 'sha': 'd' * 40}}
        if key.startswith('/git/tags/'):
            return {'object': {'type': 'commit', 'sha': self.commits[100]}}
        if key.startswith('/releases/tags/'):
            tag = key.rsplit('/', 1)[1]
            if tag in self.releases:
                return self.releases[tag]
            raise HTTPError(url, 404, 'unused version', {}, None)
        raise AssertionError(key)


def tags(answer):
    return [row['tag_name'] for row in answer['releases']]


def fails(read, words):
    try:
        read()
    except RuntimeError as exc:
        assert words in str(exc), exc
    else:
        raise AssertionError('a failed lookup was accepted')


api = GitHub()
answer = release_range(DOC, api.get)
assert answer['previous'] == BASE_TAG
assert answer['kind'] == 'forward'
assert tags(answer) == ['build-1.3.151', 'build-1.3.159', 'build-1.3.170', TARGET_TAG]
assert answer['releases'][-1] == {key: api.releases[TARGET_TAG][key]
                                  for key in ('tag_name', 'body', 'html_url')}
assert sum(call.startswith('/compare/') for call in api.calls) == 3
assert not any(call.startswith(('/deployments/14/', '/deployments/13/', '/deployments/12/'))
               for call in api.calls)

# Dev's Deployments are read the same way, and only dev's (#9784): one dev
# refused is passed over, so its build is in the range of the next.
api = GitHub()
for row in api.promotions:
    row['environment'] = 'Dev'
answer = release_range(dict(DOC, environment='dev'), api.get)
assert api.calls[0].startswith('/deployments?environment=Dev&task=deploy')
assert answer['previous'] == BASE_TAG and tags(answer)[-1] == TARGET_TAG
fails(lambda: release_range(DOC, api.get), 'no matching successful Main deployment')
api = GitHub()
api.truncate = True
fails(lambda: release_range(DOC, api.get), 'comparison')
api = GitHub()
api.status_errors.add(11)
fails(lambda: release_range(DOC, api.get), 'request failed')
api = GitHub()
api.statuses[11] = [receipt('in_progress', NOW)]
fails(lambda: release_range(DOC, api.get), 'successful Main deployment')
api = GitHub()
api.releases[TARGET_TAG]['target_commitish'] = OTHER
fails(lambda: release_range(DOC, api.get), 'commit')
api = GitHub()
api.comparison = 'behind'
answer = release_range(DOC, api.get)
assert answer['previous'] == BASE_TAG and tags(answer) == [TARGET_TAG]
assert answer['kind'] == 'rollback'
api = GitHub()
api.comparison = 'diverged'
api.releases[BASE_TAG] = released(BASE_TAG, BASE)
fails(lambda: release_range(DOC, api.get), 'diverged')
api = GitHub()
api.promotions = api.promotions[:4]
answer = release_range(DOC, api.get)
assert answer['previous'] is None and tags(answer) == [TARGET_TAG]
assert answer['kind'] == 'first'

# ---- a hotfix (#9810) -------------------------------------------------------
# build-1.3.172 is build-1.3.150 plus one fix, and Main ran it before 1.3.171's
# successor, build-1.3.173, went out.
HOT, HOT_SHA = 'build-1.3.172', '7' * 40
NEXT, NEXT_SHA = 'build-1.3.173', '8' * 40
HOT_NAME = f'Hotfix {HOT} on {BASE_TAG}'


class Lines(GitHub):
    """Main's line is BASE, then the commits, then NEXT_SHA; the hotfix is
    beside it."""
    def __init__(self, tag, sha, before, before_sha):
        super().__init__()
        self.promotions = [promotion(21, tag, sha), promotion(20, before, before_sha, '2026-12-03T00:00:00Z')]
        self.statuses = {21: [receipt('success', NOW)], 20: [receipt('success', PARENT)]}
        self.releases.update({
            BASE_TAG: released(BASE_TAG, BASE), TARGET_TAG: released(TARGET_TAG, self.commits[280]),
            HOT: released(HOT, 'main', name=HOT_NAME), NEXT: released(NEXT, NEXT_SHA)})
        self.commits[-1] = NEXT_SHA

    def get(self, url):
        key = url.split(REPO, 1)[1]
        if key.startswith('/git/ref/tags/' + HOT):
            return {'object': {'type': 'commit', 'sha': HOT_SHA}}
        if key.startswith('/compare/'):
            pair = tuple(key[len('/compare/'):].split('?')[0].split('...'))
            if pair == (BASE, HOT_SHA):
                self.calls.append(key)
                return {'status': 'ahead', 'ahead_by': 1, 'commits': [{'sha': HOT_SHA}]}
            if HOT_SHA in pair:
                return {'status': 'diverged'}
            if pair == (NEXT_SHA, BASE):
                return {'status': 'behind'}
            assert pair == (BASE, NEXT_SHA), pair
        return super().get(url)


def after(tag, sha, before, before_sha):
    return release_range({'environment': DOC['environment'], 'tag': tag, 'commit': sha,
                          'deployedUtc': DOC['deployedUtc']},
                         Lines(tag, sha, before, before_sha).get)


answer = after(HOT, HOT_SHA, BASE_TAG, BASE)
assert answer['kind'] == 'forward' and answer['previous'] == BASE_TAG
assert tags(answer) == [HOT], tags(answer)
answer = after(NEXT, NEXT_SHA, HOT, HOT_SHA)
assert answer['kind'] == 'forward' and answer['previous'] == HOT
assert tags(answer) == ['build-1.3.151', 'build-1.3.159', 'build-1.3.170', TARGET_TAG, NEXT], tags(answer)
answer = after(HOT, HOT_SHA, NEXT, NEXT_SHA)
assert answer['kind'] == 'rollback' and tags(answer) == [HOT]
print('PASS  a hotfix is news by itself, and the build after it brings what came since the build under it')
print('PASS  the release range verifies promotions, ancestry, published notes and retry paths')
