"""
News-Picture.py

Puts one picture for the News in place, for a pull request's release note
(docs/NEWS-PICTURES.md).

    python scripts/dev/News-Picture.py shot.png "The Office page of a business" --of page
    python scripts/dev/News-Picture.py shot.png "The Play page" --of launcher
    python scripts/dev/News-Picture.py shot.png "Riften's notice board" --of game --taken "Dev build 1.3.280, 24 December 2026"

It writes two files and prints the line that goes under the note's headline:

    site/public/news-<words>-<hash>.webp    the picture, at most 2560 pixels
                                            wide and 4 MB, with nothing in it
                                            of the machine that took it
    records/news-pictures/<the same>.json   where it came from, which
                                            tests/test-asset-provenance.js
                                            holds it to

--of says what it is a picture of, and the record says so in those words:

    page      a page of the game's or the site's, drawn in a browser from its
              own files, with made-up names on it and no game behind it
    launcher  a window of the launcher or the installer
    game      the game itself; --taken says on which build and when

A picture in site/public is never written over: its name ends in its own hash,
so another picture is another file. Look at the picture before you commit it.

Pillow only. Never connects to anything.
"""
import argparse
import hashlib
import io
import json
import os
import re
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# What the launcher reads of one (launcher/app/NewsPictures.cs), and a caption's
# length there, on the site and in the bot.
MAX_BYTES, MAX_WIDTH, MAX_PIXELS, MAX_CAPTION = 4 * 1024 * 1024, 2560, 16000000, 160
OURS = 'under the contributor terms in LICENSING.md (#1331)'
KINDS = {
    'page': {
        'source': "Thornswood's own page, drawn in a browser from its files in this repository, with made-up names on it and no game behind it. Any art on the page is in this register under its own path.",
        'creator': 'Thornswood',
        'licence': "Thornswood's own work, " + OURS + '.',
        'attribution': 'None needed.'},
    'launcher': {
        'source': "A window of Thornswood's own launcher or installer.",
        'creator': 'Thornswood',
        'licence': "Thornswood's own work, " + OURS + '.',
        'attribution': 'None needed.'},
    'game': {
        'source': 'Taken in the game: %s.',
        'creator': "Capture and interface: Thornswood. The scene includes Skyrim by Bethesda Game Studios and the collection's mods.",
        'licence': 'A capture made for Thornswood ' + OURS + '. The game and mod art in it keep their own rights; this registers the picture, not a right to hand that art on.',
        'attribution': "Skyrim and its art are Bethesda's."},
}


def stop(why):
    print('STOP  ' + why)
    sys.exit(1)


def picture_bytes(path):
    """The picture as WebP, within what the launcher shows, holding pixels alone."""
    with Image.open(path) as im:
        im.load()
        im = im.convert('RGB')
    scale = min(1, MAX_WIDTH / im.width, (MAX_PIXELS / (im.width * im.height)) ** 0.5)
    if scale < 1:
        im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
    out = io.BytesIO()
    im.save(out, 'WEBP', quality=88, method=6)
    if out.tell() > MAX_BYTES:
        stop('%s is %d bytes as WebP and the launcher shows none over %d: crop it to what changed' % (path, out.tell(), MAX_BYTES))
    return out.getvalue(), im.size


def main(argv=None):
    p = argparse.ArgumentParser(description='Puts a picture for the News in place and prints its line.')
    p.add_argument('picture')
    p.add_argument('caption')
    p.add_argument('--of', required=True, choices=sorted(KINDS))
    p.add_argument('--taken', default='', help='for the game: the build and the day')
    p.add_argument('--root', default=ROOT, help=argparse.SUPPRESS)
    a = p.parse_args(argv)
    caption = a.caption.strip()
    if not caption or len(caption.encode('utf-16-le')) // 2 > MAX_CAPTION or re.search(r'[\x00-\x1f\x7f\]]', caption):
        stop('a caption is 1 to %d characters on one line, with no ]' % MAX_CAPTION)
    if (a.of == 'game') != bool(a.taken.strip()):
        stop('--taken, the build and the day, goes with --of game and only with it')
    words = re.sub(r'[^a-z0-9]+', '-', re.sub("['\u2019]", '', caption.lower())).strip('-')
    if len(words) > 40:
        words = words[:41].rpartition('-')[0] or words[:40]
    words = words or 'picture'
    data, size = picture_bytes(a.picture)
    sha = hashlib.sha256(data).hexdigest()
    name = 'news-%s-%s' % (words, sha[:8])
    kind = KINDS[a.of]
    record = {
        'path': 'site/public/%s.webp' % name,
        'sha256': sha,
        'what': caption,
        'published': 'The website, Discord news and the launcher\'s News, as a captioned picture.',
        'source': kind['source'] % a.taken.strip() if a.of == 'game' else kind['source'],
        'creator': kind['creator'],
        'licence': kind['licence'],
        'attribution': kind['attribution'],
        'approved': 'Patrick, 23 December 2026: he expected pictures on releases when they help.',
        'evidence': 'docs/NEWS-PICTURES.md, and the pull request that added it.',
        'status': 'ours',
    }
    for rel, body in ((record['path'], data),
                      ('records/news-pictures/%s.json' % name, (json.dumps(record, indent=2, ensure_ascii=False) + '\n').encode('utf-8'))):
        to = os.path.join(a.root, *rel.split('/'))
        os.makedirs(os.path.dirname(to), exist_ok=True)
        with open(to, 'wb') as f:
            f.write(body)
        print('wrote %s (%d bytes)' % (rel, len(body)))
    print('%d by %d. Look at it, commit both files, and put this line under the note\'s headline:' % size)
    print()
    print('- ![%s](https://thornswood.net/%s.webp)' % (caption, name))


if __name__ == '__main__':
    main()
