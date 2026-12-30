"""
Build-Logo.py

Makes every logo picture, icon and banner from the artist's drawings (#10483).

    python scripts/dev/Build-Logo.py            writes them
    python scripts/dev/Build-Logo.py --check    writes nothing, exits 1 when one
                                                is missing or stale
    python scripts/dev/Build-Logo.py --out DIR  writes them under DIR instead
    python scripts/dev/Build-Logo.py --phone DIR
                                                writes the phone app's three icons,
                                                which TWHermesAgents holds, into DIR

The drawings are in launcher/art. Four are there now:

    logo.png               the whole logo, see-through
    banner-trees.jpg       the trees and the name, 3 to 1
    banner-you.jpg         the two "You" figures, 3 to 1
    banner-portraits.jpg   the two portraits, 3 to 1

A drawing made for one place is used in place of what is worked out here, once
it is in launcher/art under its name:

    logo-small.png         the logo for 64 pixels and under
    logo-round.png         the logo on a filled square, for what is cut round
    banner-full.png        the trees and the name, full screen
    banner-link.png        the trees and the name, 1200 x 630

So new art is: put the file in launcher/art, run this, then Build-SiteImages.py,
scripts/oneoff/make-join-card.py and Build-Backdrop.py, in that order.

The logo is never redrawn or recoloured. A place larger than the drawing gets
it enlarged, which is soft until a larger drawing is here (Patrick, 27 Dec
2026). The Dev icon and emblem have the same logo over a DEV bar, so nobody
takes one launcher for the other.

A 3 to 1 banner does not fill a 16 to 9 picture without cutting the name. Where
one is needed, the sides are cut close to the name and the stone pattern goes
on above and below as its own mirror image.

Pillow, and ffmpeg only to make a missing or stale banner.webm, the still loop
the game's menus play. Commit records/banner-loop.sha256 with the two files.
Two ffmpeg versions can write different bytes for one picture, so --check
compares the pair with that record without running ffmpeg. Never connects to
anything.

PNG compression can vary across machines. Keep the existing picture when
its scanlines and all other chunks match, including every frame in an icon.
"""
import hashlib
import io
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import zlib

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
ART = 'launcher/art/'
SMALL_UP_TO = 64
PAPER = (233, 224, 200)         # behind the logo where a picture can't be see-through

ICO = (16, 24, 32, 48, 64, 128, 256)
FAVICON = (16, 32, 48)
JPEG = 'site/public/banner.jpg'
LOOP = 'site/public/banner.webm'
LOOP_RECORD = 'records/banner-loop.sha256'

# (output, size, 'clear', 'dev' or 'round')
PICTURES = [
    ('launcher/logo.png', 256, 'clear'),
    ('launcher/logo-192.png', 192, 'clear'),
    ('launcher/logo-dev.png', 256, 'dev'),
    ('site/public/logo.png', 192, 'clear'),
    ('site/public/icon-192.png', 192, 'clear'),
    ('site/public/presence.png', 1024, 'round'),
    ('bot/thornswood-bot-512.png', 512, 'round'),
    ('bot/thornswood-bot-1024.png', 1024, 'round'),
    ('bot/server-icon-512.png', 512, 'round'),
]
# The phone app's: name, size, and how much of it the logo takes. A phone cuts
# the maskable one to a circle 80% across.
PHONE = [('icon-192.png', 192, 0.8), ('icon-512.png', 512, 0.8), ('icon-maskable-512.png', 512, 0.68)]
# (output, sizes, Dev)
ICONS = [
    ('launcher/app.ico', ICO, False),
    ('launcher/app-dev.ico', ICO, True),
    ('site/public/favicon.ico', FAVICON, False),
]

# Where banner-trees.jpg is cut for a taller picture: left, right, and the rows
# mirrored above and below. The name is x 250 to 1262, y 133 to 316.
CLOSE = (206, 1306)
# The launcher's window is narrower than 16 to 9 and its rail covers the left
# 92 pixels, so it gets more room round the name.
LAUNCHER = (45, 1400, 75, 187)
# The two trunks that reach the mirrored rows, and how far beside each the
# plain stone is that covers its mirror image.
TRUNKS = [(152, 192, 44), (1314, 1360, -50)]


def opened(name, mode):
    with Image.open(os.path.join(ROOT, ART + name)) as im:
        return im.convert(mode)


def has(name):
    return os.path.exists(os.path.join(ROOT, ART + name))


def logo_drawing(name):
    """The drawing on a square of its own size, with the clear space cut off."""
    im = opened(name, 'RGBA')
    im = im.crop(im.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox())
    side = max(im.size)
    square = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    square.paste(im, ((side - im.width) // 2, (side - im.height) // 2))
    return square


def dev_bar(side):
    """How many rows of a Dev picture the DEV bar takes."""
    return max(4, round(side * 0.22))


def logo(drawings, size, kind, share=0.8):
    if kind == 'round' and has('logo-round.png'):
        return opened('logo-round.png', 'RGB').resize((size, size), Image.LANCZOS)
    source = drawings['small' if size <= SMALL_UP_TO else 'whole']
    if kind == 'clear':
        return source.resize((size, size), Image.LANCZOS)
    if kind == 'round':
        # Inside the circle that is left when the corners are cut off.
        canvas = Image.new('RGBA', (size, size), PAPER + (255,))
        inner = round(size * share)
        canvas.alpha_composite(source.resize((inner, inner), Image.LANCZOS), ((size - inner) // 2,) * 2)
        return canvas.convert('RGB')
    bar = dev_bar(size)
    inner = size - bar
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(source.resize((inner, inner), Image.LANCZOS), (bar // 2, 0))
    d = ImageDraw.Draw(canvas)
    d.rectangle((0, inner, size - 1, size - 1), fill=(214, 181, 95, 255))
    if size >= 32:
        font = ImageFont.load_default(size=bar * 0.9)
        d.text((size / 2, inner + bar / 2), 'DEV', fill=(17, 14, 8, 255), font=font, anchor='mm')
    return canvas


def mirrored(im, above, below):
    """The picture with its own mirror image above and below it."""
    out = Image.new('RGB', (im.width, above + im.height + below))
    flipped = ImageOps.flip(im)
    out.paste(flipped.crop((0, im.height - above, im.width, im.height)), (0, 0))
    out.paste(im, (0, above))
    out.paste(flipped.crop((0, 0, im.width, below)), (0, above + im.height))
    return out


def tall_banner(width, height):
    """The trees and the whole name in a picture that is not 3 to 1."""
    if has('banner-full.png'):
        return ImageOps.fit(opened('banner-full.png', 'RGB'), (width, height), Image.LANCZOS)
    trees = opened('banner-trees.jpg', 'RGB')
    left, right = (round(x * trees.width / 1500) for x in CLOSE)
    im = trees.crop((left, 0, right, trees.height))
    more = max(0, round(im.width * height / width) - im.height)
    return mirrored(im, more // 2, more - more // 2).resize((width, height), Image.LANCZOS)


def launcher_banner(width, height):
    if has('banner-full.png'):
        return tall_banner(width, height)
    trees = opened('banner-trees.jpg', 'RGB')
    by = trees.width / 1500
    left, right, above, below = (round(n * by) for n in LAUNCHER)
    im = mirrored(trees, above, below)
    top = above + trees.height
    for x0, x1, aside in TRUNKS:
        x0, x1, aside = round(x0 * by), round(x1 * by), round(aside * by)
        plain = im.crop((x0 + aside, top, x1 + aside, im.height))
        soft = Image.new('L', plain.size, 0)
        ImageDraw.Draw(soft).rectangle((6, 6, plain.width - 7, plain.height), fill=255)
        im.paste(plain, (x0, top), soft.filter(ImageFilter.GaussianBlur(3)))
    return im.crop((left, 0, right, im.height)).resize((width, height), Image.LANCZOS)


def link_picture():
    if has('banner-link.png'):
        return opened('banner-link.png', 'RGB').resize((1200, 630), Image.LANCZOS)
    return tall_banner(1200, 630)


def saved(im, kind, **how):
    out = io.BytesIO()
    im.save(out, kind, **how)
    return out.getvalue()


def png(im):
    return saved(im, 'PNG', optimize=True)


def ico(frames):
    """An ICO of PNG frames, which is what the launcher's icon has to be."""
    at = 6 + 16 * len(frames)
    head, body = struct.pack('<HHH', 0, 1, len(frames)), b''
    for size, data in frames:
        head += struct.pack('<BBBBHHII', size % 256, size % 256, 0, 0, 1, 32, len(data), at + len(body))
        body += data
    return head + body


def png_contents(data, limit=0):
    """Ignore only the compression and chunk boundaries of one IDAT stream."""
    start = end = None
    compressed = bytearray()
    pos = 8
    while pos < len(data):
        size, kind = struct.unpack_from('>I4s', data, pos)
        after = pos + 12 + size
        if kind == b'IDAT':
            crc, = struct.unpack_from('>I', data, after - 4)
            if crc != zlib.crc32(data[pos + 4:after - 4]):
                raise ValueError('damaged PNG data')
            if start is None:
                start = pos
            elif end != pos:
                raise ValueError('interrupted PNG data')
            compressed.extend(data[pos + 8:after - 4])
            end = after
        pos = after
    stream = zlib.decompressobj()
    rows = stream.decompress(compressed, limit)
    if not stream.eof or stream.unused_data:
        raise ValueError('expected one complete PNG stream')
    # The signature, dimensions, mode, metadata and end must match byte for byte.
    return data[:start], rows, data[end:]


def same_png(old, made):
    expected = png_contents(made)
    # Bound decompression of the file on disk by the picture we just built.
    return png_contents(old, len(expected[1]) + 1) == expected


def icon_frames(data, sizes):
    frames = []
    for i, size in enumerate(sizes):
        length, offset = struct.unpack_from('<II', data, 6 + 16 * i + 8)
        frames.append((size, data[offset:offset + length]))
    # Reuse the writer to check the whole directory, offsets and file length.
    if ico(frames) != data:
        raise ValueError('invalid icon directory')
    return [frame for _, frame in frames]


def same_output(name, old, made):
    """Compare one named build() output. JPEG and WebP stay byte-exact."""
    if old == made:
        return True
    if not old:
        return False
    try:
        if name.endswith('.png'):
            return same_png(old, made)
        for icon, sizes, _ in ICONS:
            if name == icon:
                frames = zip(icon_frames(old, sizes), icon_frames(made, sizes))
                return all(same_png(a, b) for a, b in frames)
    except (ValueError, zlib.error, struct.error):
        return False
    return False


def held_still(im, seconds=60):
    """The WebP the launcher plays on its Play page: one picture, twice.

    The launcher plays an animated WebP over the still. The drawing does not
    move, so both frames are the same, each on screen for a minute."""
    data = saved(im, 'WEBP', quality=88, method=6)
    data = data[12:]                    # the VP8 chunk without its RIFF header
    w, h = (n - 1 for n in im.size)

    def chunk(name, body):
        return name + struct.pack('<I', len(body)) + body + b'\0' * (len(body) % 2)

    def three(n):
        return struct.pack('<I', n)[:3]
    frame = chunk(b'ANMF', three(0) + three(0) + three(w) + three(h) + three(seconds * 1000) + b'\2' + data)
    body = (b'WEBP' + chunk(b'VP8X', b'\2\0\0\0' + three(w) + three(h)) +
            chunk(b'ANIM', b'\0\0\0\xff' + struct.pack('<H', 0)) + frame + frame)
    return b'RIFF' + struct.pack('<I', len(body)) + body


def build():
    """Every output and its bytes. All are made before any is written."""
    drawn = drawings()
    made = {name: png(logo(drawn, size, kind)) for name, size, kind in PICTURES}
    for name, sizes, dev in ICONS:
        made[name] = ico([(size, png(logo(drawn, size, 'dev' if dev else 'clear'))) for size in sizes])
    jpg = dict(quality=90, subsampling=0, optimize=True)
    made[JPEG] = saved(tall_banner(1600, 900), 'JPEG', **jpg)
    made['site/public/og.png'] = png(link_picture())
    made['launcher/launcher-banner.jpg'] = saved(launcher_banner(1600, 900), 'JPEG', **jpg)
    made['launcher/launcher-banner.webp'] = held_still(launcher_banner(1280, 720))
    made['bot/server-banner-960x540.png'] = png(tall_banner(960, 540))
    made['bot/invite-splash-1920x1080.jpg'] = saved(tall_banner(1920, 1080), 'JPEG', **jpg)
    # The main menu's plate is 77 to 52 (Build-Backdrop.py, ASPECT).
    made['launcher/art/mainmenu.png'] = png(tall_banner(2233, 1508))
    return made


def loop_record(jpeg, video):
    """Record the exact picture ffmpeg read and the bytes it produced together."""
    return (f'{hashlib.sha256(jpeg).hexdigest()}  {JPEG}\n'
            f'{hashlib.sha256(video).hexdigest()}  {LOOP}\n').encode('ascii')


def write_loop(jpeg, video):
    """Encode one minute in a private folder. A failed run can leave a partial file."""
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-loop', '1', '-framerate', '1',
                    '-i', str(jpeg), '-t', '60',
                    '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '18', '-pix_fmt', 'yuv420p',
                    '-fflags', '+bitexact', '-flags:v', '+bitexact', '-map_metadata', '-1',
                    str(video)], check=True, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    if not video.is_file() or not video.stat().st_size:
        raise ValueError('ffmpeg produced no banner.webm')


def existing(path):
    try:
        return path.read_bytes()
    except FileNotFoundError:
        return b''


def publish(out, changed, jpeg, encode):
    # #11214. Previously a failed encode left the new JPEG in place. The
    # next build saw no JPEG change and never tried to make its video.
    # Stage on the destination volume. Each rename publishes a complete
    # file, with the record last so an interruption is visible to --check.
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out) as folder:
        stage = Path(folder)
        for name, data in changed.items():
            path = stage / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        ready = list(changed)
        if encode:
            if JPEG not in changed:
                (stage / JPEG).parent.mkdir(parents=True, exist_ok=True)
                (stage / JPEG).write_bytes(jpeg)
            write_loop(stage / JPEG, stage / LOOP)
            (stage / LOOP_RECORD).parent.mkdir(parents=True, exist_ok=True)
            (stage / LOOP_RECORD).write_bytes(loop_record(jpeg, (stage / LOOP).read_bytes()))
            ready.extend([LOOP, LOOP_RECORD])
        for name in ready:
            target = out / name
            target.parent.mkdir(parents=True, exist_ok=True)
            (stage / name).replace(target)
            print('wrote  %s (%d bytes)' % (name, target.stat().st_size))


def drawings():
    whole = logo_drawing('logo.png')
    return {'whole': whole, 'small': logo_drawing('logo-small.png') if has('logo-small.png') else whole}


def main(argv):
    if '--phone' in argv:
        folder = argv[argv.index('--phone') + 1]
        for name, size, share in PHONE:
            with open(os.path.join(folder, name), 'wb') as f:
                f.write(png(logo(drawings(), size, 'round', share)))
            print('wrote  ' + name)
        return 0
    check = '--check' in argv
    out = Path(argv[argv.index('--out') + 1] if '--out' in argv else ROOT)
    made = build()
    changed = {}
    for name, data in made.items():
        if same_output(name, existing(out / name), data):
            print('same   ' + name)
        else:
            changed[name] = data
            if check:
                print('STALE  ' + name + ' is not what the drawings build')
    video = existing(out / LOOP)
    record = existing(out / LOOP_RECORD).replace(b'\r\n', b'\n')
    encode = not video or record != loop_record(made[JPEG], video)
    if not encode:
        print('same   ' + LOOP)
    elif check:
        print('STALE  ' + LOOP + ' is missing or the pair does not match ' + LOOP_RECORD)
    if check:
        return int(bool(changed) or encode)
    if changed or encode:
        publish(out, changed, made[JPEG], encode)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
