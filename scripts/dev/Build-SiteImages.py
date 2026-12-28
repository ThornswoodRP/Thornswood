"""
Build-SiteImages.py

Builds the pictures the public pages show at the sizes they are shown at,
from the full size art in site/public and launcher/art (#3218).

    python scripts/dev/Build-SiteImages.py           writes them into site/public
    python scripts/dev/Build-SiteImages.py --check   writes nothing, exits 1 when
                                                     one is missing or stale

A Lighthouse run of thornswood.net on 21 Oct 2026 measured what the pages
sent against what they drew: logo.png, 192 by 192, is drawn in the header at
28 pixels (44 now, and the copies follow it), and a banner at full size went
to every screen, even a phone 400 pixels across.

So these are made from them, as WebP, which every browser the site supports
reads:

    logo-44.webp, logo-88.webp, logo-132.webp   the header emblem at one, two
                                                and three device pixels to
                                                a CSS pixel (srcset ... 1x 2x 3x)
    banner-trees-800.webp, -1500.webp           over the front page
    banner-you-800.webp, -1500.webp             over the front page's Apply line
    banner-portraits-800.webp, -1500.webp       over The World page

The banners are the artist's own, in launcher/art (#10483); 1500 pixels is as
wide as they are drawn. logo.png and banner.jpg stay: the structured data and
Publish-Discord.ps1 name logo.png by its address, and Go.ps1 copies banner.jpg
into the game's menu. Build-Logo.py makes both of those.

The output is the same bytes for the same input (Pillow, no timestamps in
WebP), so --check can say whether a picture in the repository was built from
the art beside it. records/asset-provenance.json names each one as derived.

Pillow only. Never connects to anything.
"""
import io
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.normpath(os.path.join(HERE, '..', '..', 'site', 'public'))
ART = '../../launcher/art/'          # from site/public

# (output, source, width, height, quality)
BUILDS = [
    ('logo-44.webp', 'logo.png', 44, 44, 90),
    ('logo-88.webp', 'logo.png', 88, 88, 90),
    ('logo-132.webp', 'logo.png', 132, 132, 90),
    ('banner-trees-800.webp', ART + 'banner-trees.jpg', 800, 267, 75),
    ('banner-trees-1500.webp', ART + 'banner-trees.jpg', 1500, 500, 75),
    ('banner-you-800.webp', ART + 'banner-you.jpg', 800, 267, 80),
    ('banner-you-1500.webp', ART + 'banner-you.jpg', 1500, 500, 80),
    ('banner-portraits-800.webp', ART + 'banner-portraits.jpg', 800, 267, 80),
    ('banner-portraits-1500.webp', ART + 'banner-portraits.jpg', 1500, 500, 80),
]


def build(source, width, height, quality):
    with Image.open(os.path.join(PUBLIC, source)) as im:
        im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB')
        if im.size != (width, height):
            im = im.resize((width, height), Image.LANCZOS)
        out = io.BytesIO()
        im.save(out, 'WEBP', quality=quality, method=6)
        return out.getvalue()


def main(argv):
    check = '--check' in argv
    stale = []
    for name, source, width, height, quality in BUILDS:
        data = build(source, width, height, quality)
        path = os.path.join(PUBLIC, name)
        have = open(path, 'rb').read() if os.path.exists(path) else None
        if have == data:
            print('same   ' + name)
            continue
        if check:
            stale.append(name)
            print('STALE  ' + name + ' is not what ' + source + ' builds')
            continue
        with open(path, 'wb') as f:
            f.write(data)
        print('wrote  ' + name + ' (' + str(len(data)) + ' bytes, from ' + source + ')')
    return 1 if stale else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
