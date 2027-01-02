"""#11214, #11217. Exercise the output step without needing Pillow or ffmpeg."""
import contextlib
import importlib.util
import io
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch
import zlib


ROOT = Path(__file__).resolve().parents[2]
JPEG = 'site/public/banner.jpg'
LOOP = 'site/public/banner.webm'
RECORD = 'records/banner-loop.sha256'
PNG = 'launcher/logo.png'
ICON = 'site/public/favicon.ico'
spec = importlib.util.spec_from_file_location('logo', ROOT / 'scripts/dev/Build-Logo.py')
logo = importlib.util.module_from_spec(spec)
with patch.dict(sys.modules, {'PIL': MagicMock()}):
    spec.loader.exec_module(logo)


def chunk(name, body):
    return struct.pack('>I', len(body)) + name + body + struct.pack('>I', zlib.crc32(name + body))


def picture(size, level=9, colour=0, note=b'', tail=b''):
    # One changed channel in the first pixel. Split the alternate stream
    # between two chunks, as a different compressor can do on a large logo.
    header = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)
    rows = bytes((0, colour)) + bytes((4 * size + 1) * size - 2)
    stream = zlib.compress(rows, level) + tail
    parts = [stream] if level else [stream[:7], stream[7:]]
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + note +
            b''.join(chunk(b'IDAT', part) for part in parts) + chunk(b'IEND', b''))


class MenuLoop(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.out = Path(folder.name) / 'menu art'
        self.jpeg = self.out / JPEG
        self.loop = self.out / LOOP
        self.made = {JPEG: b'first drawing'}
        self.encoder = b'encoder A'
        self.calls = []
        self.refuse = False
        self.empty = False
        for stub in (patch.object(logo, 'build', return_value=self.made),
                     patch.object(logo.subprocess, 'run', side_effect=self.encode)):
            stub.start()
            self.addCleanup(stub.stop)

    def encode(self, command, **options):
        self.assertEqual(command[0], 'ffmpeg')
        self.assertTrue(options['check'])
        source = Path(command[command.index('-i') + 1]).read_bytes()
        self.assertEqual(source, self.made[JPEG])
        self.calls.append(source)
        target = Path(command[-1])
        target.write_bytes(b'' if self.empty else self.encoder + source)
        if self.refuse:
            raise subprocess.CalledProcessError(1, command)

    def run_builder(self, check=False, stale=LOOP):
        args = ['--out', str(self.out)]
        if check:
            args.append('--check')
        with contextlib.redirect_stdout(io.StringIO()) as output:
            code = logo.main(args)
        if check and code:
            self.assertIn('STALE  ' + stale, output.getvalue())
        return code

    def files(self):
        return {p.relative_to(self.out): (p.read_bytes(), p.stat().st_mtime_ns)
                for p in self.out.rglob('*') if p.is_file()}

    def test_compression_only_changes_never_rewrite_png_or_icon(self):
        self.made[PNG] = picture(256, level=0)
        self.made[ICON] = logo.ico([(s, picture(s, level=0)) for s in logo.FAVICON])
        self.run_builder()
        before = self.files()
        self.made[PNG] = picture(256)
        self.made[ICON] = logo.ico([(s, picture(s)) for s in logo.FAVICON])
        for name in (PNG, ICON):
            self.assertNotEqual((self.out / name).read_bytes(), self.made[name])
        self.assertEqual(self.run_builder(check=True, stale=PNG), 0)
        self.assertEqual(self.run_builder(), 0)
        self.assertEqual(self.files(), before)
        self.assertEqual(len(self.calls), 1)

    def check_damage(self, name, damaged):
        for reason, data in damaged.items():
            with self.subTest(reason=reason):
                (self.out / name).write_bytes(data)
                before = self.files()
                self.assertEqual(self.run_builder(check=True, stale=name), 1)
                self.assertEqual(self.files(), before)
                self.assertEqual(self.run_builder(), 0)
                self.assertEqual((self.out / name).read_bytes(), self.made[name])
                self.assertEqual(len(self.calls), 1)

    def test_png_changes_and_corruption_are_stale(self):
        good = self.made[PNG] = picture(256)
        self.run_builder()
        # Cut one byte from IDAT, then give the shortened stream a valid CRC.
        image = good.index(b'IDAT')
        short = good[:image - 4] + chunk(b'IDAT', good[image + 4:-17]) + good[-12:]
        self.check_damage(PNG, {
            'pixel': picture(256, colour=1),
            'dimensions': picture(255),
            'metadata': picture(256, note=chunk(b'tEXt', b'Credit\0someone')),
            'bad image CRC': good[:-16] + bytes(4) + good[-12:],
            'short stream': short,
            'extra compressed data': picture(256, tail=zlib.compress(b'more')),
            'missing end': good[:-12],
            'truncated': good[:40],
            'trailing bytes': good + b'extra',
        })

    def test_every_icon_frame_and_directory_entry_must_match(self):
        frames = [(s, picture(s)) for s in logo.FAVICON]
        good = self.made[ICON] = logo.ico(frames)
        self.run_builder()
        self.check_damage(ICON, {
            'middle pixel': logo.ico([frames[0], (32, picture(32, colour=1)), frames[2]]),
            'missing size': logo.ico(frames[:-1]),
            'wrong frame size': logo.ico([(16, picture(32))] + frames[1:]),
            'broken last frame': logo.ico(frames[:-1] + [(48, picture(48)[:-1])]),
            'wrong directory size': good[:6] + b'\x20' + good[7:],
            'wrong offset': good[:18] + bytes(4) + good[22:],
            'truncated last frame': good[:-1],
            'trailing bytes': good + b'extra',
        })

    def test_encoder_failure_keeps_previous_pair_and_retry_rebuilds_it(self):
        self.made['launcher/logo.png'] = b'first logo'
        self.assertEqual(self.run_builder(), 0)
        before = self.files()
        self.made[JPEG] = b'next drawing'
        self.made['launcher/logo.png'] = b'next logo'
        self.refuse = True
        with self.assertRaises(subprocess.CalledProcessError):
            self.run_builder()
        self.assertEqual(self.files(), before)
        self.assertEqual(self.run_builder(check=True), 1)
        self.assertEqual(self.files(), before)
        self.refuse = False
        self.assertEqual(self.run_builder(), 0)
        self.assertEqual(self.calls, [b'first drawing', b'next drawing', b'next drawing'])
        self.assertEqual(self.loop.read_bytes(), self.encoder + self.made[JPEG])
        self.assertEqual(self.run_builder(check=True), 0)

    def test_failed_first_build_leaves_no_partial_output(self):
        self.refuse = True
        with self.assertRaises(subprocess.CalledProcessError):
            self.run_builder()
        self.assertEqual(list(self.out.rglob('*')), [])
        self.refuse = False
        self.assertEqual(self.run_builder(), 0)
        self.assertEqual(self.run_builder(check=True), 0)

    def test_missing_stale_and_empty_loop_with_matching_jpeg(self):
        self.run_builder()
        for contents in (None, b'old loop', b''):
            with self.subTest(contents=contents):
                if contents is None:
                    self.loop.unlink()
                else:
                    self.loop.write_bytes(contents)
                old = self.files()
                self.calls.clear()
                self.assertEqual(self.run_builder(check=True), 1)
                self.assertEqual(self.calls, [])
                self.assertEqual(self.files(), old)
                self.assertEqual(self.run_builder(), 0)
                self.assertEqual(self.calls, [self.made[JPEG]])
                self.assertEqual(self.files()[Path(JPEG)], old[Path(JPEG)])
                self.assertEqual(self.run_builder(check=True), 0)

    def test_interrupted_old_builder_left_new_jpeg_and_old_video(self):
        self.run_builder()
        self.made[JPEG] = b'next drawing'
        self.jpeg.write_bytes(self.made[JPEG])
        self.assertEqual(self.run_builder(check=True), 1)
        self.assertEqual(self.run_builder(), 0)
        self.assertEqual(self.loop.read_bytes(), self.encoder + self.made[JPEG])

    def test_unchanged_pair_never_needs_a_second_encoder(self):
        self.run_builder()
        before = self.files()
        self.encoder = b'encoder B'
        self.assertEqual(self.run_builder(check=True), 0)
        self.assertEqual(self.run_builder(), 0)
        self.assertEqual(self.calls, [self.made[JPEG]])
        self.assertEqual(self.files(), before)

    def test_only_the_jpeg_needs_repair(self):
        self.run_builder()
        before = self.files()
        self.jpeg.unlink()
        self.assertEqual(self.run_builder(), 0)
        self.assertEqual(self.calls, [self.made[JPEG]])
        self.assertEqual(self.files()[Path(LOOP)], before[Path(LOOP)])
        self.assertEqual(self.run_builder(check=True), 0)

    def test_record_survives_windows_line_endings_but_cannot_be_guessed(self):
        self.run_builder()
        record = self.out / RECORD
        record.write_bytes(record.read_bytes().replace(b'\n', b'\r\n'))
        self.assertEqual(self.run_builder(check=True), 0)
        self.encoder = b'encoder B'
        for contents in (None, b'unreadable\xff'):
            if contents is None:
                record.unlink()
            else:
                record.write_bytes(contents)
            before = self.files()
            self.calls.clear()
            self.assertEqual(self.run_builder(check=True), 1)
            self.assertEqual(self.calls, [])
            self.assertEqual(self.files(), before)
            self.assertEqual(self.run_builder(), 0)
            self.assertEqual(self.calls, [self.made[JPEG]])
            self.assertEqual(self.loop.read_bytes(), self.encoder + self.made[JPEG])
            self.assertEqual(self.run_builder(check=True), 0)

    def test_empty_encode_cannot_replace_a_working_pair(self):
        self.run_builder()
        before = self.files()
        self.made[JPEG] = b'next drawing'
        self.empty = True
        with self.assertRaises(ValueError):
            self.run_builder()
        self.assertEqual(self.files(), before)

    def test_check_creates_nothing_even_in_a_missing_folder(self):
        self.assertEqual(self.run_builder(check=True), 1)
        self.assertFalse(self.out.exists())
        self.assertEqual(self.calls, [])

    def test_checked_in_pair_needs_no_encoding(self):
        for name in (JPEG, LOOP, RECORD):
            target = self.out / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes((ROOT / name).read_bytes())
        self.made[JPEG] = self.jpeg.read_bytes()
        before = self.files()
        self.assertEqual(self.run_builder(check=True), 0)
        self.assertEqual(self.run_builder(), 0)
        self.assertEqual(self.files(), before)
        self.assertEqual(self.calls, [])


if __name__ == '__main__':
    unittest.main(verbosity=2)
