"""
List-HandLoops.py

Reads only. Says which one-handed weapons carry a belt loop or a sheath in
their model (a shape named Scb), and what each model is once it has the
left-hand one Simple Dual Sheath looks for (hand_loops.py, #9742).

    python scripts/dev/List-HandLoops.py --data <Data> --plugins <plugins.txt>
    pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister HandLoops'
    python scripts/dev/List-HandLoops.py --meshes <a mod's meshes folder>

WHY (#9742). An axe held in the left hand left its empty loop floating by the
hip, turned outward: no model Skyrim has carries a loop for the left hip. The
launcher puts one in, on each machine, from that machine's own game, and is
held to the bytes it must make, so somebody has to read every model once.
Skyrim's archives are on the box, and a mod's files are on GitHub's runner
while Read-NexusFile.ps1 -HandLoops has them unpacked, so this runs in both
places and prints numbers and names only, never a model.

With --plugins it takes every sword, dagger, axe and mace (WEAP, animation
type 1 to 4) of the load order by the record that wins, and prints one JSON
object a line for each model they wear:
  {"model": ..., "weapons": n, "edids": [...], "read": ..., ...} with
     "bytes" and "sha256" of the model and "madeBytes" and "madeSha256" of
       the one with the left-hand loop in it, or
     "none": true        for a model with no loop, which needs nothing, or
     "refused": why      for one hand_loops.py does not know how to mirror, or
     "missing": true     for one in no archive here and not loose (a mod's).
With --meshes it prints the same for every .nif under the folder that has a
loop, by its path there, and says how many it read. Nothing is written.
"""

import argparse
import hashlib
import importlib.util
import json
import os
import struct
import sys
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import hand_loops  # noqa: E402

ONE_HANDED = {1: 'sword', 2: 'dagger', 3: 'axe', 4: 'mace'}


def _module(name, file):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, file))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def subrecords(body, q, stop):
    while q + 6 <= stop:
        tag = body[q:q + 4]
        n = struct.unpack_from('<H', body, q + 4)[0]
        yield tag, body[q + 6:q + 6 + n]
        q += 6 + n


def weapons(audit, data, order):
    """{(plugin, form id): (edid, model, animation type)} for every WEAP, the
    last plugin's record winning."""
    out = {}
    for plugin in order:
        with open(audit.own_plugins.plugin_path(data, plugin), 'rb') as fh:
            buf = fh.read()
        _flags, masters, p = audit.plugin_header(buf)
        while p + 24 <= len(buf):
            sig = buf[p:p + 4]
            size = struct.unpack_from('<I', buf, p + 4)[0]
            if sig == b'GRUP':
                # Only the weapons' own group, so a plugin is not read whole.
                top = struct.unpack_from('<i', buf, p + 12)[0] == 0
                p += size if top and buf[p + 8:p + 12] != b'WEAP' else 24
                continue
            flags, fid = struct.unpack_from('<II', buf, p + 8)
            body_at, p = p + 24, p + 24 + size
            if sig != b'WEAP':
                continue
            if flags & audit.COMPRESSED:
                body = audit.own_plugins.inflate(buf[body_at:p], plugin, sig, fid)
            else:
                body = buf[body_at:p]
            idx = fid >> 24
            key = (masters[idx].lower() if idx < len(masters) else plugin.lower(), fid & 0xFFFFFF)
            edid, model, kind = '', '', 0
            for tag, value in subrecords(body, 0, len(body)):
                if tag == b'EDID':
                    edid = value.split(b'\0')[0].decode('latin-1')
                elif tag == b'MODL':
                    model = value.split(b'\0')[0].decode('latin-1')
                elif tag == b'DNAM' and value:
                    kind = value[0]
            out[key] = (edid, model, kind)
    return out


def said(data):
    """What there is to say of one model's bytes."""
    try:
        out = hand_loops.made(data)
    except hand_loops.NoLoop:
        return {'none': True}
    except (hand_loops.HasLeft, hand_loops.Refused) as e:
        return {'refused': str(e), 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
    return {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
            'madeBytes': len(out), 'madeSha256': hashlib.sha256(out).hexdigest()}


def of_folder(folder):
    read = loops = refused = 0
    for at, dirs, files in os.walk(folder):
        dirs.sort()
        for f in sorted(files):
            if not f.lower().endswith('.nif'):
                continue
            read += 1
            path = os.path.join(at, f)
            with open(path, 'rb') as fh:
                row = said(fh.read())
            if 'none' in row:
                continue
            loops += 1
            refused += 'refused' in row
            print(json.dumps(dict({'model': os.path.relpath(path, folder).replace(os.sep, '\\')}, **row)))
    print('%d model(s) read, %d with a loop, %d of them refused' % (read, loops, refused))
    return 0


def of_load_order(data, plugins):
    nodes = _module('list_model_nodes_loops', 'List-ModelNodes.py')
    audit = _module('audit_papyrus_loops', 'Audit-PapyrusEvents.py')
    order, missing = audit.load_order(data, plugins)
    if missing:
        print('note: %d plugin(s) of plugins.txt are not in %s: %s' % (len(missing), data, ', '.join(missing)))
    models, held = {}, 0
    for edid, model, kind in weapons(audit, data, order).values():
        if kind not in ONE_HANDED or not model:
            continue
        held += 1
        models.setdefault(model.replace('/', '\\').lower(), [model, []])[1].append(edid)
    listing = {}
    for arch in sorted(os.listdir(data)):
        if arch.lower().endswith('.bsa'):
            listing[arch] = set(nodes.bsa.names(os.path.join(data, arch)))
    count = {'loop': 0, 'none': 0, 'refused': 0, 'missing': 0}
    for key in sorted(models):
        model, edids = models[key]
        row = {'model': model, 'weapons': len(edids), 'edids': sorted(edids)[:6]}
        where, _found, body = nodes.find(data, model, order, listing)
        if body is None:
            row['missing'] = True
        else:
            row['read'] = where
            row.update(said(body))
        count['missing' if 'missing' in row else 'none' if 'none' in row else
              'refused' if 'refused' in row else 'loop'] += 1
        print(json.dumps(row))
    print('%d one-handed weapon(s) wear %d model(s): %d with a loop to mirror, %d with none, %d refused, %d not here' %
          (held, len(models), count['loop'], count['none'], count['refused'], count['missing']))
    return 0


def main():
    ap = argparse.ArgumentParser(description='Which one-handed weapons carry a belt loop, and each with a left-hand one.')
    ap.add_argument('--data')
    ap.add_argument('--plugins')
    ap.add_argument('--meshes')
    args = ap.parse_args()
    if bool(args.meshes) == bool(args.data) or bool(args.data) != bool(args.plugins):
        print('STOP. Give --data with --plugins, or --meshes by itself.')
        return 2
    folder = args.meshes or args.data
    if not os.path.isdir(folder):
        print('STOP. %s is not a folder.' % folder)
        return 1
    return of_folder(folder) if args.meshes else of_load_order(args.data, args.plugins)


if __name__ == '__main__':
    sys.exit(main())
