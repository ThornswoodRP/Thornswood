#!/usr/bin/env python3
"""
New-ScriptPack.py

Makes the script pack: every Papyrus script a game PC's Data folder holds, in
one file the box can keep, so the content tools that read scripts read the
same ones there as on the PC. Issue #3105. Or the pack in two parts (#4155):
the game's own, and the collection's, which needs no game.

    python scripts/mods/New-ScriptPack.py --out <folder>
    python scripts/mods/New-ScriptPack.py --data D:\\Game\\Data --out <folder>
    python scripts/mods/New-ScriptPack.py --base --data D:\\Game\\Data --out <folder>
    python scripts/mods/New-ScriptPack.py --collection <laid-out folder> --out <folder>

WHY. Build-CrimeTable.py reads every script of the load order (through
Audit-PapyrusEvents.py's script_index) to say which ones touch a bounty. The
scripts are in Skyrim - Misc.bsa, the Creation Club archives, the mods' own
archives and Data\\Scripts. Measured 21 Oct on One (#3105): about 15,700
.pex across 33 archives and 515 loose files, 15,496 of them the ones the game
resolves. The box holds none of those archives, so on 26 Oct the whole
rebuild there stopped at the crime table with 14,553 attached scripts
missing. Sending the archives whole would move about 2.5 GB, nearly all of it
meshes and textures, for 1,700 scripts outside Misc; this sends the scripts.

WHY TWO PARTS (#4155). The one pack is made from one game PC's Data folder,
so the collection's scripts could only be refreshed where the game and the
collection were both installed, though only Bethesda's pinned archives need
the game. 14,302 of the 15,595 scripts in the pack of 9 Nov come from the six
archives records\\skyrim-files.json pins, and change only with the game
build; the other 1,293 come from the collection. Measured 22 Dec 2026: the
published revision's modlist (records\\collection-modlist.wabbajack, revision
18) places 23 of the pack's 24 mod archives (the 24th, atlas map
markers.bsa, is a mod the collection dropped) and 496 loose scripts,
SKSE's own among them, each with its size and xxHash64.

  --base             packs only the archives records\\skyrim-files.json pins,
                     from --data, each one that carries a script held to its
                     pinned size and sha1; nothing loose, no mod's archive.
                     Made again only when the game build changes.
  --collection DIR   packs the scripts the modlist (--modlist, by default
                     records\\collection-modlist.wabbajack) places, read from
                     DIR, a folder laid out as that modlist lays it out
                     (mods\\<mod>\\...: the launcher's Mods folder, or any
                     install of the modlist). No game needed. Only the mods
                     its profile has on count; a loose script two mods place
                     is the one Mod Organizer 2's priority gives the game,
                     the higher in the profile's modlist.txt; every file it
                     packs is held to the modlist's size and xxHash64, and an
                     archive the modlist places that DIR lacks stops it,
                     since its scripts cannot be known, unless --no-scripts
                     FILE names it: an archive the caller read and found no
                     script in (Install-NexusRevision.ps1 -KeepScripts keeps
                     only the archives that hold one, #9908).

  --holding A [B ...] writes nothing: prints each of the archives named that
                     holds a script, one a line, so a layout keeps only those
                     (Install-NexusRevision.ps1 -KeepScripts, #9908). An
                     archive it cannot read stops it, exit 1, since whether
                     it holds one is not known.

WHAT IT WRITES, into --out:
  papyrus-scripts.zip   archives/<archive>/<path in the archive> for every
                        .pex of every .bsa in the Data folder that holds one,
                        and loose/<name>.pex for each file of Data\\Scripts.
                        Every archive goes in, whatever the load order: the
                        pack is what the folder holds, and script_index picks
                        the winners by the load order of each run, the same
                        way it does from the archives themselves. Entries are
                        sorted and dated 1 Jan 1980, so the same Data folder
                        always makes the same bytes.
  papyrus-scripts.json  the record: the pack's size and sha256 and what it
                        holds. The whole pack is for reading on the PC that
                        made it; the box takes the two parts instead (#9908),
                        since a whole pack is that PC's collection, frozen.
  With --base or --collection, papyrus-scripts-base.zip or
  papyrus-scripts-collection.zip in the same shape, and its record beside it
  (.json), which also names the part and the game build or the collection
  revision and the modlist's sha256. Audit-PapyrusEvents.py reads the two
  parts together as it reads the one pack. The base part's record is
  committed as records\\papyrus-scripts-base.json, and
  scripts\\mods\\Send-GameArchives.ps1 -ScriptPack sends the part only when
  it is those bytes; the box makes each collection revision's part itself
  (Install-NexusRevision.ps1 -KeepScripts, CollectionStore.ps1). Nothing is
  written when a check stops it.

The pack holds Bethesda's and the mods' scripts, so it goes only to the
box's C:\\Thornswood-GameData, which is staff-only and served by nothing, like
the archives beside it. It is never committed, and nor is either part.
"""
import argparse
import base64
import hashlib
import io
import json
import os
import re
import struct
import sys
import zipfile
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(HERE, '..', 'dev'))
import bsa  # noqa: E402

PACK = 'papyrus-scripts.zip'
RECORD = 'papyrus-scripts.json'
BASE_PACK = 'papyrus-scripts-base.zip'
COLLECTION_PACK = 'papyrus-scripts-collection.zip'
PINS = os.path.join(REPO, 'records', 'skyrim-files.json')
MODLIST = os.path.join(REPO, 'records', 'collection-modlist.wabbajack')
STAMP = (1980, 1, 1, 0, 0, 0)
BAD_ARCHIVE = (OSError, ValueError, struct.error, zlib.error, IndexError)


# xxHash64, seed 0: the hash Wabbajack names every file by. Python has no
# xxHash without a package, and it is short.
P1 = 11400714785074694791
P2 = 14029467366897019727
P3 = 1609587929392839161
P4 = 9650029242287828579
P5 = 2870177450012600261
M64 = 0xFFFFFFFFFFFFFFFF


def _rotl(x, r):
    return ((x << r) | (x >> (64 - r))) & M64


def _round(acc, lane):
    return (_rotl((acc + lane * P2) & M64, 31) * P1) & M64


class XXH64(object):
    def __init__(self):
        self.v = [(P1 + P2) & M64, P2, 0, (-P1) & M64]
        self.total = 0
        self.tail = b''

    def update(self, data):
        data = self.tail + bytes(data)
        self.total += len(data) - len(self.tail)
        n = len(data) - len(data) % 32
        v1, v2, v3, v4 = self.v
        for a, b, c, d in struct.iter_unpack('<4Q', memoryview(data)[:n]):
            v1 = (_rotl((v1 + a * P2) & M64, 31) * P1) & M64
            v2 = (_rotl((v2 + b * P2) & M64, 31) * P1) & M64
            v3 = (_rotl((v3 + c * P2) & M64, 31) * P1) & M64
            v4 = (_rotl((v4 + d * P2) & M64, 31) * P1) & M64
        self.v = [v1, v2, v3, v4]
        self.tail = data[n:]
        return self

    def intdigest(self):
        v1, v2, v3, v4 = self.v
        if self.total >= 32:
            h = (_rotl(v1, 1) + _rotl(v2, 7) + _rotl(v3, 12) + _rotl(v4, 18)) & M64
            for v in (v1, v2, v3, v4):
                h = ((h ^ _round(0, v)) * P1 + P4) & M64
        else:
            h = P5
        h = (h + self.total) & M64
        t, p = self.tail, 0
        while p + 8 <= len(t):
            h ^= _round(0, struct.unpack_from('<Q', t, p)[0])
            h = (_rotl(h, 27) * P1 + P4) & M64
            p += 8
        if p + 4 <= len(t):
            h ^= (struct.unpack_from('<I', t, p)[0] * P1) & M64
            h = (_rotl(h, 23) * P2 + P3) & M64
            p += 4
        while p < len(t):
            h ^= (t[p] * P5) & M64
            h = (_rotl(h, 11) * P1) & M64
            p += 1
        h ^= h >> 33
        h = (h * P2) & M64
        h ^= h >> 29
        h = (h * P3) & M64
        return h ^ (h >> 32)


def xxh64(data):
    return XXH64().update(data).intdigest()


def xxh64_file(path):
    x = XXH64()
    with open(path, 'rb') as fh:
        for chunk in iter(lambda: fh.read(1 << 22), b''):
            x.update(chunk)
    return x.intdigest()


def file_hash(path, kind):
    if kind == 'sha1':
        h = hashlib.sha1()
        with open(path, 'rb') as fh:
            for chunk in iter(lambda: fh.read(1 << 22), b''):
                h.update(chunk)
        return h.hexdigest()
    return xxh64_file(path)


def archive_scripts(path):
    """[path in the archive] of each .pex in its scripts folder, the ones
    entries() packs."""
    return sorted(n for n in bsa.names(path) if n.endswith('.pex') and n.rsplit('/', 1)[0] == 'scripts')


def entries(data):
    """[(name in the pack, bytes)], sorted, and what each source gave."""
    out, archives, unreadable = [], {}, []
    for archive in sorted(os.listdir(data), key=str.lower):
        if not archive.lower().endswith('.bsa'):
            continue
        try:
            files = bsa.read(os.path.join(data, archive), 'scripts')
        except BAD_ARCHIVE as exc:
            unreadable.append('%s: %s' % (archive, exc))
            continue
        pex = sorted(p for p in files if p.endswith('.pex'))
        if not pex:
            continue
        archives[archive] = len(pex)
        out += [('archives/%s/%s' % (archive, p), files[p]) for p in pex]
    loose = 0
    folder = os.path.join(data, 'Scripts')
    if os.path.isdir(folder):
        for f in sorted(os.listdir(folder), key=str.lower):
            full = os.path.join(folder, f)
            if f.lower().endswith('.pex') and os.path.isfile(full):
                with open(full, 'rb') as fh:
                    out.append(('loose/' + f, fh.read()))
                loose += 1
    return out, archives, loose, unreadable


def held_archive(path, name, size, kind, want, problems):
    """The scripts of one archive, once it is the bytes its record names, or
    None with why in problems. An archive with no script is not hashed: it
    adds nothing to the pack."""
    if not os.path.isfile(path):
        problems.append('%s is not at %s' % (name, path))
        return None
    if os.path.getsize(path) != size:
        problems.append('%s is %d bytes, not the %d its record names' % (name, os.path.getsize(path), size))
        return None
    try:
        if not archive_scripts(path):
            return {}
        if file_hash(path, kind) != want:
            problems.append('%s is not the bytes its record names (%s)' % (name, kind))
            return None
        files = bsa.read(path, 'scripts')
    except BAD_ARCHIVE as exc:
        problems.append('%s could not be read: %s' % (name, exc))
        return None
    return dict((p, files[p]) for p in sorted(files) if p.endswith('.pex'))


def base_entries(data, pins_path):
    """The base part: the scripts of each archive the pins name, from data."""
    with io.open(pins_path, encoding='utf-8') as fh:
        pins = json.load(fh)
    out, archives, problems = [], {}, []
    pinned = sorted(((k.split('\\')[-1], v) for k, v in pins['files'].items()
                     if k.lower().startswith('data\\') and k.count('\\') == 1 and k.lower().endswith('.bsa')),
                    key=lambda kv: kv[0].lower())
    for name, pin in pinned:
        files = held_archive(os.path.join(data, name), name, pin['bytes'], 'sha1', pin['sha1'], problems)
        if files:
            archives[name] = len(files)
            out += [('archives/%s/%s' % (name, p), b) for p, b in files.items()]
    return out, archives, pins.get('build'), problems


def read_modlist(path):
    """What a Wabbajack modlist places that the script pack carries, for the
    mods its profile has on: {'revision', 'archives': {archive: [placed]},
    'loose': {script file name: [placed]}}, each placed {'mod', 'to',
    'size', 'hash', 'priority'}, priority 0 the highest. A file is an archive
    at a mod's top (mods\\<mod>\\<name>.bsa) or a script in its Scripts
    folder (mods\\<mod>\\Scripts\\<name>.pex), where the game reads them."""
    with zipfile.ZipFile(path) as z:
        modlist = json.loads(z.read('modlist'))
        profiles = [d for d in modlist['Directives']
                    if re.match(r'^profiles\\[^\\]+\\modlist\.txt$', d['To'], re.I) and 'SourceDataID' in d]
        if len(profiles) != 1:
            raise ValueError('%s has %d Mod Organizer 2 profiles, so which mods are on is not one answer'
                             % (path, len(profiles)))
        text = z.read(profiles[0]['SourceDataID']).decode('utf-8')
    on = [line[1:] for line in text.splitlines() if line.startswith('+')]
    rank = dict((mod, i) for i, mod in enumerate(on))
    archives, loose = {}, {}
    for d in modlist['Directives']:
        parts = d['To'].split('\\')
        if len(parts) < 3 or parts[0].lower() != 'mods' or parts[1] not in rank:
            continue
        placed = {'mod': parts[1], 'to': d['To'], 'size': d['Size'], 'priority': rank[parts[1]],
                  'hash': struct.unpack('<Q', base64.b64decode(d['Hash']))[0]}
        if len(parts) == 3 and parts[2].lower().endswith('.bsa'):
            archives.setdefault(parts[2], []).append(placed)
        elif len(parts) == 4 and parts[2].lower() == 'scripts' and parts[3].lower().endswith('.pex'):
            loose.setdefault(parts[3].lower(), []).append(dict(placed, name=parts[3]))
    version = str(modlist.get('Version', ''))
    revision = int(version.split('.')[0]) if version.split('.')[0].isdigit() else None
    return {'revision': revision, 'archives': archives, 'loose': loose}


def collection_entries(layout, listed, no_scripts=()):
    """The collection part: the scripts the modlist places, read from layout.
    no_scripts names the archives (by the modlist's mods\\<mod>\\<name>.bsa)
    the caller read and found no script in, which may be missing from layout:
    an archive with no script adds nothing to the part."""
    out, archives, problems = [], {}, []
    none = set(n.lower() for n in no_scripts)
    by_name = {}
    for name, placed in listed['archives'].items():
        by_name.setdefault(name.lower(), []).extend(placed)
    for low in sorted(by_name):
        placed = by_name[low]
        name = placed[0]['to'].split('\\')[-1]
        if len(placed) > 1:
            problems.append('%s is placed by %d mods (%s), and the game reads one archive of a name'
                            % (name, len(placed), ', '.join(sorted(p['mod'] for p in placed))))
            continue
        p = placed[0]
        if p['to'].lower() in none and not os.path.exists(os.path.join(layout, *p['to'].split('\\'))):
            continue
        files = held_archive(os.path.join(layout, *p['to'].split('\\')), name, p['size'], 'xxh64', p['hash'], problems)
        if files:
            archives[name] = len(files)
            out += [('archives/%s/%s' % (name, q), b) for q, b in files.items()]
    loose = 0
    for low in sorted(listed['loose']):
        p = min(listed['loose'][low], key=lambda x: x['priority'])
        path = os.path.join(layout, *p['to'].split('\\'))
        if not os.path.isfile(path):
            problems.append('%s is not at %s' % (p['name'], path))
            continue
        with open(path, 'rb') as fh:
            data = fh.read()
        if len(data) != p['size'] or xxh64(data) != p['hash']:
            problems.append('%s (%s) is not the bytes the modlist names' % (p['name'], p['mod']))
            continue
        out.append(('loose/' + p['name'], data))
        loose += 1
    return out, archives, loose, problems


def write_pack(found, out, name):
    """The pack's bytes, written to out\\name: entries sorted, dated 1 Jan
    1980, so the same scripts always make the same bytes."""
    os.makedirs(out, exist_ok=True)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for entry, data in found:
            info = zipfile.ZipInfo(entry, STAMP)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, data)
    raw = buf.getvalue()
    with open(os.path.join(out, name), 'wb') as fh:
        fh.write(raw)
    return raw


def write_record(out, name, record):
    with io.open(os.path.join(out, name), 'w', encoding='utf-8', newline='\n') as fh:
        fh.write(json.dumps(record, indent=1, sort_keys=True) + '\n')


def stop(problems, what):
    print('STOP. %d problem(s) with %s, so the pack would not be what it stands for. Nothing was written:'
          % (len(problems), what))
    for p in problems:
        print('  ' + p)
    return 1


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=r'C:\Thornswood\Game\Data', help="the game's Data folder")
    ap.add_argument('--out', help='the folder the pack and its record are written to (not with --holding)')
    part = ap.add_mutually_exclusive_group()
    part.add_argument('--base', action='store_true', help='only the archives --pins names, from --data')
    part.add_argument('--collection', metavar='DIR', help='the scripts --modlist places, from a folder it laid out')
    ap.add_argument('--pins', default=PINS, help='records/skyrim-files.json')
    ap.add_argument('--modlist', default=MODLIST, help='records/collection-modlist.wabbajack')
    ap.add_argument('--no-scripts', metavar='FILE', help="with --collection: a list of the modlist's archives (mods\\<mod>\\<name>.bsa, a line each) read elsewhere and found to hold no script, which may be missing from DIR")
    part.add_argument('--holding', nargs='+', metavar='ARCHIVE', help='print each of these archives that holds a script')
    args = ap.parse_args(argv)

    if args.holding:
        unreadable = []
        for path in args.holding:
            try:
                if archive_scripts(path):
                    print(path)
            except BAD_ARCHIVE as exc:
                unreadable.append('%s: %s' % (path, exc))
        if unreadable:
            print('STOP. %d archive(s) could not be read, so whether they hold a script is not known:' % len(unreadable))
            for u in unreadable:
                print('  ' + u)
            return 1
        return 0
    if not args.out:
        ap.error('--out is needed: the folder the pack and its record are written to')

    if args.collection:
        try:
            listed = read_modlist(args.modlist)
        except (OSError, ValueError, KeyError, zipfile.BadZipFile) as exc:
            print('STOP. %s cannot be read as the modlist: %s. Nothing was written.' % (args.modlist, exc))
            return 1
        no_scripts = []
        if args.no_scripts:
            with io.open(args.no_scripts, encoding='utf-8') as fh:
                no_scripts = [l.strip() for l in fh if l.strip()]
        found, archives, loose, problems = collection_entries(args.collection, listed, no_scripts)
        if problems:
            return stop(problems, args.collection)
        with open(args.modlist, 'rb') as fh:
            modlist_sha = hashlib.sha256(fh.read()).hexdigest()
        raw = write_pack(found, args.out, COLLECTION_PACK)
        record = {'part': 'collection', 'revision': listed['revision'], 'modlist': modlist_sha, 'loose': loose,
                  '_note': 'The collection part of the script pack (#4155): the scripts the modlist with this sha256 '
                           'places, made by scripts/mods/New-ScriptPack.py --collection from a folder it laid out, '
                           'with no game. Audit-PapyrusEvents.py reads it with papyrus-scripts-base.zip.'}
        name = COLLECTION_PACK
    elif args.base:
        try:
            found, archives, build, problems = base_entries(args.data, args.pins)
        except (OSError, ValueError, KeyError) as exc:
            print('STOP. %s cannot be read as the game\'s pins: %s. Nothing was written.' % (args.pins, exc))
            return 1
        if problems:
            return stop(problems, args.data)
        if not archives:
            return stop(['no archive %s pins carries a script' % args.pins], args.data)
        raw = write_pack(found, args.out, BASE_PACK)
        loose = 0
        record = {'part': 'base', 'build': build, 'loose': 0,
                  '_note': 'The base part of the script pack (#4155): the scripts of the archives '
                           'records/skyrim-files.json pins for this game build, made by scripts/mods/New-ScriptPack.py '
                           '--base. Audit-PapyrusEvents.py reads it with papyrus-scripts-collection.zip.'}
        name = BASE_PACK
    else:
        if not os.path.isfile(os.path.join(args.data, 'Skyrim - Misc.bsa')):
            print('STOP. %s holds no Skyrim - Misc.bsa, so it is not a game\'s Data folder. Nothing was written.' % args.data)
            return 1
        found, archives, loose, unreadable = entries(args.data)
        if unreadable:
            print('STOP. %d archive(s) could not be read, so the pack would lack their scripts. Nothing was written:' % len(unreadable))
            for u in unreadable:
                print('  ' + u)
            return 1
        raw = write_pack(found, args.out, PACK)
        record = {
            '_note': 'The script pack scripts/mods/New-ScriptPack.py made from a game PC\'s Data folder (#3105). '
                     'scripts/mods/Send-GameArchives.ps1 sends it to the box\'s C:\\Thornswood-GameData only when it '
                     'is these bytes; scripts/mods/OnBox.ps1 links it into each run\'s data folder, where '
                     'scripts/dev/Audit-PapyrusEvents.py reads it in place of the archives the box does not hold. '
                     'Remake it when the collection adds, removes or changes an archive or loose script.',
            'loose': loose,
        }
        name = PACK
    record.update({'file': name, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(),
                   'scripts': len(found), 'archives': archives})
    rec_name = name[:-4] + '.json'
    write_record(args.out, rec_name, record)
    print('%s: %d scripts, %d from %d archives and %d loose, %d bytes, sha256 %s'
          % (os.path.join(args.out, name), len(found), len(found) - loose, len(archives), loose, len(raw), record['sha256']))
    print('The record is %s.%s' % (os.path.join(args.out, rec_name),
                                   ' Copy it to records\\papyrus-scripts-base.json.' if name == BASE_PACK else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main())
