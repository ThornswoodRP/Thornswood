#!/usr/bin/env python3
"""
script-pack-split-cases.py

The script pack in two parts (#4155): a base part made only from the archives
records/skyrim-files.json pins, and a collection part made from a folder the
collection's modlist laid out, with no game, each file held to the modlist's
own size and xxHash64. Audit-PapyrusEvents.py reads the two parts as it reads
the one pack. Until 22 Dec 2026 New-ScriptPack.py made one pack from a game
PC's whole Data folder, so the collection's scripts could only be refreshed
where the game and the collection were both installed.

tests/test-4155-script-pack-split.js runs it; on its own:

    python tests/script-pack-split-cases.py

Builds its own archives, modlist and folders in a temp folder. Reads the
committed records/collection-modlist.wabbajack for the checks against the
real records. Writes nothing in the repo.
"""
import base64
import hashlib
import importlib.util
import io
import json
import os
import shutil
import struct
import sys
import tempfile
import zipfile
from collections import defaultdict

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, 'scripts', 'dev'))


def load(name, rel):
    spec = importlib.util.spec_from_file_location(name, os.path.join(REPO, rel))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


PACKER = load('new_script_pack', os.path.join('scripts', 'mods', 'New-ScriptPack.py'))
APE = load('audit_papyrus_events', os.path.join('scripts', 'dev', 'Audit-PapyrusEvents.py'))
bsa105 = load('bsa105_fixture', os.path.join('tests', 'fixtures', 'bsa105.py')).bsa105

passed = failed = 0


def yes(label, ok, saw=''):
    global passed, failed
    if ok:
        passed += 1
        print('PASS  ' + label)
    else:
        failed += 1
        print('FAIL  ' + label)
        if saw:
            print('      saw: %s' % (saw,))


def has(name):
    return hasattr(PACKER, name)


# ---------------------------------------------------------------- fixtures --

def put(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as fh:
        fh.write(data)


def pex(name):
    # A stand-in for a compiled script: the packs carry bytes, never read them.
    return b'\xfa\x57\xc0\xde' + name.encode('ascii') * 3


def pack_entries(path):
    with zipfile.ZipFile(path) as z:
        return {i.filename: z.read(i) for i in z.infolist()}


def run(argv):
    buf = io.StringIO()
    old = sys.stdout
    sys.stdout = buf
    try:
        code = PACKER.main(argv)
    except (TypeError, SystemExit) as exc:
        code = 'raised %r' % (exc,)
    finally:
        sys.stdout = old
    return code, buf.getvalue()


ROOT = tempfile.mkdtemp(prefix='tw-4155-')
try:
    # ------------------------------------------------- the hash, on real files
    yes('N1 New-ScriptPack.py has xxh64, the hash the modlist names files by', has('xxh64'))
    if has('xxh64'):
        yes('N2 xxh64 of nothing is ef46db3751d8e999, the published value', PACKER.xxh64(b'') == 0xEF46DB3751D8E999)
        z = zipfile.ZipFile(os.path.join(REPO, 'records', 'collection-modlist.wabbajack'))
        mod = json.loads(z.read('modlist'))
        good = bad = 0
        for d in mod['Directives']:
            if d['$type'] == 'InlineFile':
                data = z.read(d['SourceDataID'])
                want = struct.unpack('<Q', base64.b64decode(d['Hash']))[0]
                good, bad = (good + 1, bad) if PACKER.xxh64(data) == want else (good, bad + 1)
        yes('N3 it gives the hash the committed modlist names for each of its own files (%d of them)' % good,
            good > 100 and bad == 0, '%d right, %d wrong' % (good, bad))

    # ------------------------------------------------------------ the base --
    data = os.path.join(ROOT, 'Data')
    misc = bsa105([('scripts', [('actor.pex', pex('vanilla actor')), ('ts_misc.pex', pex('misc'))])])
    cc = bsa105([('scripts', [('ccfish.pex', pex('fish'))])])
    moda = bsa105([('scripts', [('moda_quest.pex', pex('moda quest'))])])
    put(os.path.join(data, 'Skyrim - Misc.bsa'), misc)
    put(os.path.join(data, 'ccFish.bsa'), cc)
    put(os.path.join(data, 'ModA.bsa'), moda)
    put(os.path.join(data, 'Scripts', 'actor.pex'), pex('skse actor'))
    pins = os.path.join(ROOT, 'skyrim-files.json')

    def write_pins(entries):
        with open(pins, 'w') as fh:
            json.dump({'build': '1.6.1170', 'files': entries}, fh)
    pinned = {
        'Data\\Skyrim - Misc.bsa': {'bytes': len(misc), 'sha1': hashlib.sha1(misc).hexdigest()},
        'Data\\ccFish.bsa': {'bytes': len(cc), 'sha1': hashlib.sha1(cc).hexdigest()},
        'Data\\Skyrim.esm': {'bytes': 1, 'sha1': '0' * 40},
    }
    write_pins(pinned)
    out = os.path.join(ROOT, 'base')
    code, said = run(['--base', '--data', data, '--pins', pins, '--out', out])
    bpack = os.path.join(out, 'papyrus-scripts-base.zip')
    yes('B1 --base packs a Data folder (exit %s)' % code, code == 0 and os.path.isfile(bpack), said)
    got = pack_entries(bpack) if os.path.isfile(bpack) else {}
    yes('B2 the base part holds every script of the pinned archives, under their names',
        got.get('archives/Skyrim - Misc.bsa/scripts/actor.pex') == pex('vanilla actor') and
        got.get('archives/Skyrim - Misc.bsa/scripts/ts_misc.pex') == pex('misc') and
        got.get('archives/ccFish.bsa/scripts/ccfish.pex') == pex('fish'), sorted(got))
    yes('B3 and nothing else: no mod archive and no loose script', sorted(got) == [
        'archives/Skyrim - Misc.bsa/scripts/actor.pex', 'archives/Skyrim - Misc.bsa/scripts/ts_misc.pex',
        'archives/ccFish.bsa/scripts/ccfish.pex'], sorted(got))
    rec = {}
    try:
        with open(os.path.join(out, 'papyrus-scripts-base.json')) as fh:
            rec = json.load(fh)
    except (OSError, ValueError):
        pass
    raw = open(bpack, 'rb').read() if os.path.isfile(bpack) else b''
    yes('B4 its record names the part, the game build, the bytes and sha256, and what it holds',
        rec.get('part') == 'base' and rec.get('build') == '1.6.1170' and rec.get('file') == 'papyrus-scripts-base.zip' and
        rec.get('bytes') == len(raw) and rec.get('sha256') == hashlib.sha256(raw).hexdigest() and
        rec.get('archives') == {'Skyrim - Misc.bsa': 2, 'ccFish.bsa': 1} and rec.get('loose') == 0 and rec.get('scripts') == 3, rec)
    out2 = os.path.join(ROOT, 'base2')
    run(['--base', '--data', data, '--pins', pins, '--out', out2])
    yes('B5 the same folder makes the same bytes', raw and open(os.path.join(out2, 'papyrus-scripts-base.zip'), 'rb').read() == raw)

    put(os.path.join(data, 'ccFish.bsa'), cc[:-1] + b'X')
    out3 = os.path.join(ROOT, 'base3')
    code, said = run(['--base', '--data', data, '--pins', pins, '--out', out3])
    yes('B6 a pinned archive that is not its pinned bytes stops it, naming it, and nothing is written',
        code != 0 and 'STOP' in said and 'ccFish.bsa' in said and not os.path.exists(os.path.join(out3, 'papyrus-scripts-base.zip')), said)
    put(os.path.join(data, 'ccFish.bsa'), cc)
    pinned['Data\\ccCurios.bsa'] = {'bytes': 10, 'sha1': '1' * 40}
    write_pins(pinned)
    code, said = run(['--base', '--data', data, '--pins', pins, '--out', out3])
    yes('B7 a pinned archive the folder lacks stops it, naming it',
        code != 0 and 'STOP' in said and 'ccCurios.bsa' in said and not os.path.exists(os.path.join(out3, 'papyrus-scripts-base.zip')), said)
    del pinned['Data\\ccCurios.bsa']
    write_pins(pinned)

    # ------------------------------------------------------ the collection --
    layout = os.path.join(ROOT, 'Mods')
    modlist = os.path.join(ROOT, 'thornswood.wabbajack')
    files = {
        'mods\\Mod A\\ModA.bsa': moda,
        'mods\\Mod A\\ModA - Textures.bsa': bsa105([('textures', [('a.dds', b'DDS ' * 8)])]),
        'mods\\Mod A\\Scripts\\shared.pex': pex('shared from A'),
        'mods\\Mod A\\Scripts\\moda_only.pex': pex('only A'),
        'mods\\Mod B\\scripts\\shared.pex': pex('shared from B'),
        'mods\\SKSE\\Scripts\\actor.pex': pex('skse actor'),
        'mods\\Mod Off\\Scripts\\off.pex': pex('off'),
        'mods\\Mod A\\meshes\\a.nif': b'nif',
    }

    def write_modlist(listed, version='7.0.0.0', profile='# MO2\r\n+Mod B\r\n+SKSE\r\n+Mod A\r\n-Mod Off\r\n'):
        directives = []
        for to, b in sorted(listed.items()):
            directives.append({'$type': 'FromArchive', 'ArchiveHashPath': ['AAAAAAAAAAA=', to.split('\\')[-1]],
                               'Hash': base64.b64encode(struct.pack('<Q', PACKER.xxh64(b))).decode() if has('xxh64') else '',
                               'Size': len(b), 'To': to})
        pb = profile.encode()
        directives.append({'$type': 'InlineFile', 'SourceDataID': 'inline-00001', 'Size': len(pb),
                           'Hash': base64.b64encode(struct.pack('<Q', PACKER.xxh64(pb))).decode() if has('xxh64') else '',
                           'To': 'profiles\\Thornswood\\modlist.txt'})
        with zipfile.ZipFile(modlist, 'w') as z:
            z.writestr('modlist', json.dumps({'Name': 'Thornswood', 'Version': version, 'Archives': [], 'Directives': directives}))
            z.writestr('inline-00001', pb)
    write_modlist(files)
    for to, b in files.items():
        put(os.path.join(layout, *to.split('\\')), b)
    put(os.path.join(layout, 'mods', 'Mod A', 'Scripts', 'stray.pex'), pex('stray'))
    cout = os.path.join(ROOT, 'coll')
    code, said = run(['--collection', layout, '--modlist', modlist, '--out', cout])
    cpack = os.path.join(cout, 'papyrus-scripts-collection.zip')
    yes('C1 --collection packs a laid-out folder with no game in it (exit %s)' % code, code == 0 and os.path.isfile(cpack), said)
    got = pack_entries(cpack) if os.path.isfile(cpack) else {}
    yes('C2 the scripts of every archive the modlist places go in under the archive\'s name',
        got.get('archives/ModA.bsa/scripts/moda_quest.pex') == pex('moda quest'), sorted(got))
    yes('C3 a loose script two mods place is the one MO2\'s priority gives the game (the higher in modlist.txt)',
        got.get('loose/shared.pex') == pex('shared from B'), got.get('loose/shared.pex'))
    yes('C4 each other loose script of a mod that is on goes in', got.get('loose/moda_only.pex') == pex('only A') and got.get('loose/actor.pex') == pex('skse actor'))
    yes('C5 a mod the profile has off, a file the modlist does not place and an archive with no script stay out',
        bool(got) and 'loose/off.pex' not in got and 'loose/stray.pex' not in got and not any('Textures' in k for k in got), sorted(got))
    crec = {}
    try:
        with open(os.path.join(cout, 'papyrus-scripts-collection.json')) as fh:
            crec = json.load(fh)
    except (OSError, ValueError):
        pass
    craw = open(cpack, 'rb').read() if os.path.isfile(cpack) else b''
    yes('C6 its record names the part, the revision, the modlist\'s sha256, the bytes and sha256, and what it holds',
        crec.get('part') == 'collection' and crec.get('revision') == 7 and
        crec.get('modlist') == hashlib.sha256(open(modlist, 'rb').read()).hexdigest() and
        crec.get('file') == 'papyrus-scripts-collection.zip' and crec.get('bytes') == len(craw) and
        crec.get('sha256') == hashlib.sha256(craw).hexdigest() and crec.get('archives') == {'ModA.bsa': 1} and
        crec.get('loose') == 3 and crec.get('scripts') == 4, crec)
    cout2 = os.path.join(ROOT, 'coll2')
    run(['--collection', layout, '--modlist', modlist, '--out', cout2])
    yes('C7 the same folder makes the same bytes', craw and open(os.path.join(cout2, 'papyrus-scripts-collection.zip'), 'rb').read() == craw)

    sk = os.path.join(layout, 'mods', 'SKSE', 'Scripts', 'actor.pex')
    put(sk, pex('skse actoR'))
    cout3 = os.path.join(ROOT, 'coll3')
    code, said = run(['--collection', layout, '--modlist', modlist, '--out', cout3])
    yes('C8 a script that is not the modlist\'s bytes, at the same size, stops it, naming it, and nothing is written',
        code != 0 and 'STOP' in said and 'actor.pex' in said and not os.path.exists(os.path.join(cout3, 'papyrus-scripts-collection.zip')), said)
    put(sk, pex('skse actor'))
    ma = os.path.join(layout, 'mods', 'Mod A', 'ModA.bsa')
    put(ma, moda[:-1] + b'Q')
    code, said = run(['--collection', layout, '--modlist', modlist, '--out', cout3])
    yes('C9 an archive that carries scripts and is not the modlist\'s bytes stops it',
        code != 0 and 'STOP' in said and 'ModA.bsa' in said and not os.path.exists(os.path.join(cout3, 'papyrus-scripts-collection.zip')), said)
    put(ma, moda)
    os.remove(os.path.join(layout, 'mods', 'Mod A', 'ModA - Textures.bsa'))
    code, said = run(['--collection', layout, '--modlist', modlist, '--out', cout3])
    yes('C10 an archive the modlist places that the folder lacks stops it, since its scripts cannot be known',
        code != 0 and 'STOP' in said and 'ModA - Textures.bsa' in said, said)
    nolist = os.path.join(ROOT, 'no-scripts.txt')
    put(nolist, b'mods\\Mod A\\ModA - Textures.bsa\n')
    cout4 = os.path.join(ROOT, 'coll4')
    code, said = run(['--collection', layout, '--modlist', modlist, '--no-scripts', nolist, '--out', cout4])
    craw4 = None
    if code == 0:
        with open(os.path.join(cout4, 'papyrus-scripts-collection.zip'), 'rb') as fh:
            craw4 = fh.read()
    yes('C10b one --no-scripts names (read elsewhere, holding no script, #9908) may be missing, and the part is the same bytes',
        code == 0 and craw and craw4 == craw, said)
    put(nolist, b'mods\\Mod A\\ModA - Textures.bsa\nmods\\Mod A\\ModA.bsa\n')
    code, said = run(['--collection', layout, '--modlist', modlist, '--no-scripts', nolist, '--out', os.path.join(ROOT, 'coll5')])
    c5 = os.path.join(ROOT, 'coll5', 'papyrus-scripts-collection.zip')
    yes('C10c one it names that is there is read and held as ever: its scripts go in',
        code == 0 and os.path.isfile(c5) and pack_entries(c5) == got, said)
    put(os.path.join(layout, 'mods', 'Mod A', 'ModA - Textures.bsa'), files['mods\\Mod A\\ModA - Textures.bsa'])
    two = dict(files)
    two['mods\\Mod B\\ModA.bsa'] = moda
    put(os.path.join(layout, 'mods', 'Mod B', 'ModA.bsa'), moda)
    write_modlist(two)
    code, said = run(['--collection', layout, '--modlist', modlist, '--out', cout3])
    yes('C11 two mods placing an archive of one name stops it, since the game reads only one',
        code != 0 and 'STOP' in said and 'ModA.bsa' in said, said)
    os.remove(os.path.join(layout, 'mods', 'Mod B', 'ModA.bsa'))
    write_modlist(files)

    # ------------------------------------- the audit reads the two parts --
    real = os.path.join(ROOT, 'Real')
    for n, b in (('Skyrim - Misc.bsa', misc), ('ccFish.bsa', cc), ('ModA.bsa', moda)):
        put(os.path.join(real, n), b)
    for n, b in (('shared.pex', pex('shared from B')), ('moda_only.pex', pex('only A')), ('actor.pex', pex('skse actor'))):
        put(os.path.join(real, 'Scripts', n), b)
    box = os.path.join(ROOT, 'Box')
    os.makedirs(box)
    order = ['Skyrim.esm', 'ccFish.esl', 'ModA.esp']

    def index_of(folder):
        stats = defaultdict(int)
        stats['unreadable archives'] = []
        try:
            return APE.script_index(folder, order, stats), None
        except APE.NoScripts as exc:
            return None, str(exc)
    want, _ = index_of(real)
    if os.path.isfile(bpack):
        shutil.copy(bpack, os.path.join(box, 'papyrus-scripts-base.zip'))
    if os.path.isfile(cpack):
        shutil.copy(cpack, os.path.join(box, 'papyrus-scripts-collection.zip'))
    have, err = index_of(box)
    yes('A1 a folder holding the two parts reads every script as the folder they stand for does, from the same place',
        have is not None and want is not None and have == want,
        err or sorted(set((have or {}).items()) ^ set((want or {}).items()))[:6])
    yes('A2 the loose script that wins in the game wins here too: SKSE\'s actor over Skyrim - Misc.bsa\'s',
        have is not None and have.get('actor') == ('Data\\Scripts', pex('skse actor')), (have or {}).get('actor'))
    if os.path.isfile(os.path.join(box, 'papyrus-scripts-collection.zip')):
        os.remove(os.path.join(box, 'papyrus-scripts-collection.zip'))
    have, err = index_of(box)
    yes('A3 the base part alone stops it, naming the part that is not there', have is None and err and 'papyrus-scripts-collection.zip' in err, err)
    if os.path.isfile(cpack):
        shutil.copy(cpack, os.path.join(box, 'papyrus-scripts-collection.zip'))
    put(os.path.join(box, 'papyrus-scripts.zip'), b'PK\x05\x06' + b'\x00' * 18)
    have, err = index_of(box)
    yes('A4 the whole pack beside the two parts stops it: two sources for one script', have is None and err and 'papyrus-scripts.zip' in err, err)
    os.remove(os.path.join(box, 'papyrus-scripts.zip'))
    put(os.path.join(box, 'papyrus-scripts-collection.zip'), b'not a zip, as a part the account cannot open reads')
    have, err = index_of(box)
    yes('A5 a part that cannot be read stops it, naming the part, and the audit does not read on without its scripts (#10613)',
        have is None and err and 'papyrus-scripts-collection.zip' in err and 'cannot be read' in err, err)

    # ------------------------------------- which archives hold a script --
    # --holding (#9908): the layout keeps only the archives that hold one.
    hold = os.path.join(ROOT, 'holding')
    with_script = os.path.join(hold, 'WithScript.bsa')
    no_script = os.path.join(hold, 'Textures.bsa')
    deep_script = os.path.join(hold, 'Deep.bsa')
    not_one = os.path.join(hold, 'NotOne.bsa')
    put(with_script, bsa105([('scripts', [('ws_quest.pex', pex('ws'))]), ('meshes', [('a.nif', b'nif')])]))
    put(no_script, bsa105([('textures', [('a.dds', b'dds')])]))
    put(deep_script, bsa105([('scripts\\source', [('ds.pex', pex('deep'))])]))
    put(not_one, b'not an archive at all')
    code, said = run(['--holding', with_script, no_script, deep_script])
    lines = [l for l in said.splitlines() if l]
    yes('H1 --holding prints only the archive whose scripts folder holds a script, and writes nothing (exit %s)' % code,
        code == 0 and lines == [with_script] and sorted(os.listdir(hold)) == ['Deep.bsa', 'NotOne.bsa', 'Textures.bsa', 'WithScript.bsa'], said)
    code, said = run(['--holding', with_script, not_one])
    yes('H2 an archive it cannot read stops it, naming the archive, so no script is left out unseen (exit %s)' % code,
        code == 1 and 'STOP.' in said and 'NotOne.bsa' in said, said)
    err_was = sys.stderr
    sys.stderr = io.StringIO()
    try:
        code, said = run(['--data', data])
        said += sys.stderr.getvalue()
    finally:
        sys.stderr = err_was
    yes('H3 without --holding, --out is still needed (exit %s)' % code, code not in (0, 1), said)

    # ------------------------------------------- against the real records --
    if has('read_modlist'):
        # The whole pack's record (records/papyrus-scripts.json) went with
        # the whole pack on 23 Dec 2026 (#9908): measured from it on 22 Dec,
        # every mod archive it held but one the collection dropped is placed
        # by the committed modlist, and every other archive is one
        # records/skyrim-files.json pins, so the two parts hold all of it.
        listed = PACKER.read_modlist(os.path.join(REPO, 'records', 'collection-modlist.wabbajack'))
        yes('R3 the committed modlist places SKSE\'s own scripts, so the collection part carries them',
            any(s.lower() == 'actor.pex' for s in listed['loose']), len(listed['loose']))
        # The six scripts the box's pack of 26 Oct lacked (#10103): the
        # collection part of the committed revision carries every one.
        six = ['actorutil.pex', 'jsonutil.pex', 'miscutil.pex', 'objectutil.pex', 'papyrusutil.pex', 'storageutil.pex']
        yes('R4 the committed modlist places PapyrusUtil and the five other scripts the box\'s old pack lacked',
            all(n in set(k.lower() for k in listed['loose']) for n in six), [n for n in six if n not in set(k.lower() for k in listed['loose'])])
    else:
        yes('R1 New-ScriptPack.py reads the modlist (read_modlist)', False)
finally:
    shutil.rmtree(ROOT, ignore_errors=True)

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
