"""
List-ModelTriggers.py

Reads only. Says which activators carry a trigger volume inside their model,
and where it is in the model: every activator (ACTI) of the load order, by
the record that wins, its model (MODL) read the way List-ModelNodes.py reads
one, and in that model each Havok body on a layer a person can set off
(a phantom or a body on TRIGGER, ACTORZONE, GASTRAP and the like).

    python scripts/dev/List-ModelTriggers.py --data <Data> --plugins <plugins.txt>
    pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister ModelTriggers'

WHY (#8991). A pressure plate or a tripwire has no XPRM: the volume that
fires its OnTriggerEnter when somebody steps on it is a phantom in the
plate's model (List-ModelNodes.py read TrapStonePressurePlate02.nif on 21 Dec
2026: a bhkSimpleShapePhantom on L_TRIGGER, a box 40 by 40 by 7 half sizes,
7 up). The server makes trigger volumes only from XPRM, so the plate in
Bleak Falls Barrow heard nobody and its axes never swung. The engine is to
make the trigger from the model, and it needs each model's trigger: this
lists all of them, so none is left out by reading models one at a time.

What it prints, one JSON object a line:
  {"model": ..., "read": ..., "activators": n, "edids": [...],
   "body": "bhkSimpleShapePhantom", "layer": n, "layerName": ...,
   "node": ..., "shape": "box", "center": [x, y, z],
   "halfExtents": [x, y, z], "turned": bool, "turn": rows}
  for a box. center and turn are the box's in the model (the root at 0, 0,
  0), with the node it hangs on, the body's own transform and a
  bhkTransformShape applied. "turned" says the box does not lie along the
  model's axes. A sphere gives "radius" for halfExtents; a convex shape gives
  "min" and "max" of its points in the model and "planes", each [nx, ny,
  nz, d] with a point inside when nx*x + ny*y + nz*z + d <= 0; another shape
  gives "shape" and "unread": true.
  {"model": ..., "missing": true, "activators": n, "edids": [...]} for a
  model in no archive and not loose.
Then a line saying how many activators and models were read and how many
carry a trigger. Nothing is written.
"""

import argparse
import importlib.util
import json
import os
import struct
import sys
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)


def _module(name, file):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, file))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


audit = _module('audit_papyrus_triggers', 'Audit-PapyrusEvents.py')
nodes_mod = _module('list_model_nodes_triggers', 'List-ModelNodes.py')
bsa = nodes_mod.bsa

# The layers whose bodies the game sends OnTriggerEnter for when a person
# walks in: the COLL records' trigger volumes that collide with
# L_CHARCONTROLLER (Primitive::PersonTriggerLayers in the engine fork reads
# them from the plugins; these are its answer for Skyrim.esm). Listed here
# only to choose what to print; the engine decides again from the records.
PERSON_LAYERS = {12, 22, 24, 52, 54}
BODIES = {'bhkSimpleShapePhantom', 'bhkAabbPhantom', 'bhkRigidBody', 'bhkRigidBodyT'}


def subrecords(body, q, stop):
    while q + 6 <= stop:
        tag = body[q:q + 4]
        n = struct.unpack_from('<H', body, q + 4)[0]
        yield tag, body[q + 6:q + 6 + n]
        q += 6 + n


def activators(data, order):
    """{(plugin, form id): (edid, model)} for every ACTI, the last plugin's
    record winning."""
    out = {}
    for plugin in order:
        with open(audit.own_plugins.plugin_path(data, plugin), 'rb') as fh:
            buf = fh.read()
        try:
            _flags, masters, start = audit.plugin_header(buf)
        except (ValueError, struct.error):
            print('could not read %s' % plugin)
            continue
        p, end, count = start, len(buf), len(masters)
        while p + 24 <= end:
            sig = buf[p:p + 4]
            size = struct.unpack_from('<I', buf, p + 4)[0]
            if sig == b'GRUP':
                p += 24
                continue
            flags, fid = struct.unpack_from('<II', buf, p + 8)
            body_at, p = p + 24, p + 24 + size
            if sig != b'ACTI':
                continue
            idx = fid >> 24
            key = (masters[idx] if idx < count else plugin.lower(), fid & 0xFFFFFF)
            if flags & audit.COMPRESSED:
                try:
                    body = zlib.decompress(buf[body_at + 4:p])
                except zlib.error:
                    print('could not inflate ACTI %08X in %s' % (fid, plugin))
                    continue
                q, stop = 0, len(body)
            else:
                body, q, stop = buf, body_at, p
            edid, model = '', ''
            for tag, value in subrecords(body, q, stop):
                if tag == b'EDID':
                    edid = value.split(b'\0')[0].decode('latin-1')
                elif tag == b'MODL':
                    model = value.split(b'\0')[0].decode('latin-1')
            out[key] = (edid, model)
    return out


def mul(a, b):
    return [[sum(a[r][k] * b[k][c] for k in range(3)) for c in range(3)] for r in range(3)]


def apply(m, v):
    return [sum(m[r][k] * v[k] for k in range(3)) for r in range(3)]


IDENT = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]


def triggers(rows):
    """Each body on a person's trigger layer, placed in the model."""
    by = {r['block']: r for r in rows if 'block' in r}
    owner = {r['body']: r for r in rows if r.get('collision') and 'body' in r}
    out = []
    for r in rows:
        if r.get('type') not in BODIES or r.get('layer') not in PERSON_LAYERS:
            continue
        coll = owner.get(r['block'], {})
        node = by.get(coll.get('node'), {})
        # Node, then a bhkRigidBodyT's own transform, then any transform
        # shapes. A phantom's transform is its node's place in the model
        # written a second time, and the game moves the phantom with its node,
        # so applying both put the gas traps' boxes twice as far out (#9933).
        # "bodyApart" names one that is not its node's, so it can be read.
        turn = node.get('turnInModel', IDENT)
        move = list(node.get('inModel', [0, 0, 0]))
        scale = node.get('scaleInModel', 1.0)
        own = r.get('transform')
        apart = own and r['type'] == 'bhkSimpleShapePhantom' and (
            any(abs(own['move'][k] - move[k]) > 0.1 for k in range(3)) or
            any(abs(own['turn'][i][j] - turn[i][j]) > 0.01 for i in range(3) for j in range(3)))
        if own and r['type'] == 'bhkRigidBodyT':
            move = [move[k] + scale * v for k, v in enumerate(apply(turn, own['move']))]
            turn = mul(turn, own['turn'])
        shape = by.get(r.get('shape'))
        while shape and shape.get('type') in ('bhkTransformShape', 'bhkConvexTransformShape'):
            t = shape.get('transform')
            if t:
                move = [move[k] + scale * v for k, v in enumerate(apply(turn, t['move']))]
                turn = mul(turn, t['turn'])
            shape = by.get(shape.get('shape'))
        row = {'body': r['type'], 'layer': r['layer'], 'layerName': r.get('layerName'),
               'node': coll.get('nodeName', '')}
        if apart:
            row['bodyApart'] = own
        turned = any(abs(turn[i][j] - IDENT[i][j]) > 0.001 for i in range(3) for j in range(3))
        kind = shape.get('type') if shape else None
        if kind == 'bhkBoxShape':
            row.update({'shape': 'box', 'center': [round(v, 2) for v in move],
                        'halfExtents': [round(v * scale, 2) for v in shape['halfExtents']]})
        elif kind == 'bhkSphereShape':
            row.update({'shape': 'sphere', 'center': [round(v, 2) for v in move],
                        'radius': round(shape['radius'] * scale, 2)})
        elif kind == 'bhkConvexVerticesShape' and 'points' in shape:
            pts = [[move[k] + scale * v for k, v in enumerate(apply(turn, p))] for p in shape['points']]
            planes = []
            for n in shape.get('normals', []):
                nn = apply(turn, n[:3])
                d = n[3] * scale - sum(nn[k] * move[k] for k in range(3))
                planes.append([round(v, 4) for v in nn] + [round(d, 2)])
            row.update({'shape': 'convex', 'min': [round(min(p[k] for p in pts), 2) for k in range(3)],
                        'max': [round(max(p[k] for p in pts), 2) for k in range(3)], 'planes': planes})
        else:
            row.update({'shape': kind or '', 'unread': True})
        row['turned'] = turned
        row['turn'] = [[round(v, 4) for v in t] for t in turn]
        out.append(row)
    return out


def main():
    ap = argparse.ArgumentParser(description='Which activators carry a trigger inside their model.')
    ap.add_argument('--data', required=True)
    ap.add_argument('--plugins', required=True)
    args = ap.parse_args()
    if not os.path.isdir(args.data):
        print('STOP. %s is not a folder.' % args.data)
        return 1
    order, missing = audit.load_order(args.data, args.plugins)
    if missing:
        print('note: %d plugin(s) of plugins.txt are not in %s: %s' % (len(missing), args.data, ', '.join(missing)))
    actis = activators(args.data, order)
    models = {}
    for (_plugin, _fid), (edid, model) in sorted(actis.items()):
        if model:
            models.setdefault(model.replace('/', '\\').lower(), [model, []])[1].append(edid)
    listing = {}
    for arch in sorted(os.listdir(args.data)):
        if arch.lower().endswith('.bsa'):
            try:
                listing[arch] = set(bsa.names(os.path.join(args.data, arch)))
            except (ValueError, OSError, struct.error) as e:
                print('could not read %s: %s' % (arch, e))
    with_trigger = unread = 0
    for key in sorted(models):
        model, edids = models[key]
        head = {'model': model, 'activators': len(edids), 'edids': sorted(edids)[:8]}
        where, _found, data = nodes_mod.find(args.data, model, order, listing)
        if data is None:
            print(json.dumps(dict(head, missing=True)))
            continue
        try:
            rows = nodes_mod.nodes(data)
        except (ValueError, struct.error, IndexError) as e:
            print(json.dumps(dict(head, read=where, unreadable=str(e))))
            unread += 1
            continue
        found = triggers(rows)
        if found:
            with_trigger += 1
        for t in found:
            print(json.dumps(dict(head, read=where, **t)))
    print('%d activator(s), %d model(s), %d with a trigger, %d unreadable' %
          (len(actis), len(models), with_trigger, unread))
    return 0


if __name__ == '__main__':
    sys.exit(main())
