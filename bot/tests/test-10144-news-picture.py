"""test-10144-news-picture.py

scripts/dev/News-Picture.py puts a picture for the News in place (#10144): the
picture, its own provenance file, and the line for the release note. Run on
pictures made here, into a folder of its own.

    python bot/tests/test-10144-news-picture.py

Exits 1 when a check fails. Never connects to anything.
"""
import os
import sys
# bot\, the folder above: the bot's tests sit in bot\tests (#5341), where
# Pillow is, and _pyguard is found from there.
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import hashlib
import json
import re
import subprocess
import tempfile

from PIL import Image

ROOT = os.path.dirname(HERE)
TOOL = os.path.join(ROOT, 'scripts', 'dev', 'News-Picture.py')
# The shape the site, the app and the bot draw (tests/fixtures/news-picture-cases.json).
LINE = re.compile(r'^- !\[([^\]]+)\]\(https://thornswood\.net/(news-[a-z0-9-]+\.webp)\)$', re.M)
failed = []


def check(ok, what, got=''):
    print(('PASS  ' if ok else 'FAIL  ') + what + ('' if ok or got == '' else '  got %r' % (got,)))
    if not ok:
        failed.append(what)


with tempfile.TemporaryDirectory() as tmp:
    def run(*args):
        r = subprocess.run([sys.executable, TOOL, *args, '--root', tmp], capture_output=True, text=True, encoding='utf-8')
        return r.returncode, r.stdout + r.stderr

    def made():
        return sorted(os.path.relpath(os.path.join(d, f), tmp).replace(os.sep, '/') for d, _, files in os.walk(tmp) for f in files if f.startswith('news-'))

    shot = os.path.join(tmp, 'shot.png')
    exif = Image.Exif()
    exif[0x010F] = 'A maker'
    Image.new('RGB', (4000, 1000), (90, 60, 30)).save(shot, exif=exif)

    code, out = run(shot, "A hold's court under Office, with made-up names on it", '--of', 'page')
    line = LINE.search(out)
    check(code == 0 and bool(line), 'it prints the line for the note, in the shape the News draws', out)
    name = line[2] if line else ''
    check(name.startswith('news-a-holds-court-under-office-') and not name.startswith('news-a-hold-s'), 'the name is the caption\'s words, whole', name)
    check(made() == ['records/news-pictures/%s.json' % name[:-5], 'site/public/' + name], 'it writes the picture and its record', made())
    with open(os.path.join(tmp, 'site', 'public', name), 'rb') as f:
        data = f.read()
    with open(os.path.join(tmp, 'records', 'news-pictures', name[:-5] + '.json'), encoding='utf-8') as f:
        record = json.load(f)
    sha = hashlib.sha256(data).hexdigest()
    check(record['sha256'] == sha and sha[:8] in name and record['path'] == 'site/public/' + name, 'the record holds the picture to its hash', record)
    check('no game behind it' in record['source'], 'a page is said to be a page', record['source'])
    with Image.open(os.path.join(tmp, 'site', 'public', name)) as im:
        check(im.format == 'WEBP' and im.size == (2560, 640) and not im.getexif(), 'it is a WebP at most 2560 wide, with nothing of the machine that took it', (im.format, im.size))

    before = made()
    for what, args in (('a caption with no words', ['  ', '--of', 'page']), ('a caption over 160', ['a' * 161, '--of', 'page']),
                       ('a caption with a bracket', ['One [two]', '--of', 'page']), ('a game picture with no build and day', ['Riften', '--of', 'game']),
                       ('a page with a build', ['Riften', '--of', 'page', '--taken', 'Dev build 1'])):
        code, out = run(shot, *args)
        check(code == 1 and 'STOP' in out and made() == before, what + ' is refused and nothing is written', out)
    code, out = run(shot, 'Riften at dusk', '--of', 'game', '--taken', 'Dev build 1.3.280, 24 December 2026')
    with open(os.path.join(tmp, *[p for p in made() if p.endswith('.json') and 'dusk' in p][0].split('/')), encoding='utf-8') as f:
        game = json.load(f)
    check(code == 0 and 'Dev build 1.3.280' in game['source'] and 'Bethesda' in game['attribution'], 'a game picture says when it was taken and whose art is in it', game)

print()
print('%d failed' % len(failed))
sys.exit(1 if failed else 0)
