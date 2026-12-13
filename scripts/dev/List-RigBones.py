"""
List-RigBones.py

Reads only. Says what a creature's rig is made of, from its two files:
skeleton.hkx, the Havok rig the game animates and ragdolls, and
skeleton.nif, the node tree the body mesh is skinned to. Writes nothing.

    python scripts/dev/List-RigBones.py <file.hkx or file.nif> [...]
    pwsh scripts/release/Nexus-Run.ps1 -Line 'Read-NexusFile -Mod 1988 -FileId 469854 -Rigs Creature Rig/HDT/meshes/actors/falmer/character assets/skeleton.hkx'

WHY (#8603). A tester saw the Falmer skirts in Chillwind Depths flick and
clip upward. The skirt is part of Skyrim's own Falmer body mesh, skinned to
the skirt bones, and nothing of the collection replaces that mesh. What the
collection does replace is the Falmer's skeleton.hkx and skeleton.nif: XP32
Maximum Skeleton puts its "Creature Rig\\HDT" rig and its creature skeleton
mesh over Skyrim's. Which bones the game animates, which of them the ragdoll
holds and where each rests is in those files, so this reads them, to set
the collection's rig beside Skyrim's own, bone by bone.

What it prints, one JSON object a line, for each file:
  {"file": ..., "kind": "hkx"|"nif", "bytes": n, "sha256": ...}
  hkx:
    {"object": offset, "class": ...}            every object in the packfile
    {"skeleton": name, "bones": n, "floatSlots": [...]}  each hkaSkeleton
    {"skeleton": name, "bone": i, "name": ..., "parent": j, "parentName": ...,
     "t": [x, y, z], "r": [x, y, z, w], "s": [x, y, z], "lockTranslation": b}
    {"ragdoll": skeleton name, "bodies": n}      the hkaRagdollInstance
    {"ragdoll": skeleton name, "bone": i, "name": ..., "body": k, "bodyName": ...}
    {"mapper": [skeleton A, skeleton B], "simple": n, "chain": n, "unmapped": [...]}
    {"mapper": [...], "a": bone name in A, "b": bone name in B}  each simple mapping
  nif:
    every node as List-ModelNodes.py lists it, and
    {"extra": name, "value": ...}  every NiStringExtraData (a physics file a
    skeleton points to is named in one)
  {"read": file, "ok": true|false, "why": ...}  last, for each file

Every pointer is followed through the packfile's own fixups, never guessed
from where a field "should" be: a field this cannot follow is said, and the
file is not read further than that. The layouts are Havok 2010.2.0's for a
64 bit packfile (Skyrim Special Edition, "hk_2010.2.0-r1", 8 byte pointers);
a 32 bit file (Skyrim 2011) is read with 4 byte pointers the same way.
"""
import hashlib
import importlib.util
import json
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

MAGIC = (0x57E0E057, 0x10C0C010)


class RigError(Exception):
    pass


def _model_nodes():
    """List-ModelNodes.py's nif reader, which has a dash in its name."""
    spec = importlib.util.spec_from_file_location('list_model_nodes', os.path.join(HERE, 'List-ModelNodes.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class Packfile:
    """A Havok binary packfile: its sections, fixups and objects."""

    def __init__(self, b):
        self.b = b
        if len(b) < 64 or struct.unpack_from('<II', b, 0) != MAGIC:
            raise RigError('not a Havok packfile (no 57E0E057 10C0C010 magic)')
        self.file_version = struct.unpack_from('<i', b, 12)[0]
        self.ptr, little, _reuse, _ebco = b[16], b[17], b[18], b[19]
        if little != 1:
            raise RigError('a big endian packfile, which no Skyrim file is')
        if self.ptr not in (4, 8):
            raise RigError('pointers of %d bytes' % self.ptr)
        nsec, self.contents_sec, self.contents_off, _cn_sec, _cn_off = struct.unpack_from('<5i', b, 20)
        self.version = b[40:56].split(b'\0')[0].decode('latin-1')
        at = 64
        sec_size = 48
        if self.file_version >= 11:
            at += struct.unpack_from('<h', b, 62)[0]
            sec_size = 64
        self.sections = []
        for i in range(nsec):
            o = at + i * sec_size
            tag = b[o:o + 19].split(b'\0')[0].decode('latin-1')
            start, loc, glob, virt, exp, imp, end = struct.unpack_from('<7i', b, o + 20)
            self.sections.append({'tag': tag, 'start': start, 'local': loc, 'global': glob,
                                  'virtual': virt, 'exports': exp, 'imports': imp, 'end': end})
        names = [s['tag'] for s in self.sections]
        if '__data__' not in names or '__classnames__' not in names:
            raise RigError('sections %s, not the __classnames__ and __data__ a packfile has' % names)
        self.data_i = names.index('__data__')
        self.cn_i = names.index('__classnames__')
        d = self.sections[self.data_i]
        self.base = d['start']
        self.size = d['local']
        self.local = {}
        for o in range(d['start'] + d['local'], d['start'] + d['global'] - 7, 8):
            src, dst = struct.unpack_from('<ii', b, o)
            if src != -1:
                self.local[src] = dst
        self.glob = {}
        for o in range(d['start'] + d['global'], d['start'] + d['virtual'] - 11, 12):
            src, sec, dst = struct.unpack_from('<iii', b, o)
            if src != -1:
                self.glob[src] = (sec, dst)
        self.objects = {}
        cn = self.sections[self.cn_i]['start']
        for o in range(d['start'] + d['virtual'], d['start'] + d['exports'] - 11, 12):
            src, sec, name_at = struct.unpack_from('<iii', b, o)
            if src == -1:
                continue
            if sec != self.cn_i:
                raise RigError('object at %d names its class in section %d' % (src, sec))
            self.objects[src] = self.cstr(cn + name_at)
        self.order = sorted(self.objects)

    def cstr(self, at):
        end = self.b.index(b'\0', at)
        return self.b[at:end].decode('latin-1')

    def span(self, obj):
        """Where an object's bytes end: the next object, or the data's end."""
        i = self.order.index(obj)
        return self.order[i + 1] if i + 1 < len(self.order) else self.size

    def string(self, field):
        """The hkStringPtr (or char*) at a field of the data section, or None."""
        if field in self.local:
            return self.cstr(self.base + self.local[field])
        if struct.unpack_from('<Q' if self.ptr == 8 else '<I', self.b, self.base + field)[0] == 0:
            return None
        raise RigError('the string at %d has no fixup' % field)

    def text_in(self, obj):
        """The first name an object's own fields point to: the first fixup in
        its bytes that lands on printable text ending in a NUL, starting where
        a string starts. A rigid body's name (hkpWorldObject m_name) is the
        only text it points to; an array its fixups point to is not text."""
        for f in sorted(x for x in self.local if obj <= x < self.span(obj)):
            at = self.base + self.local[f]
            if self.local[f] > 0 and self.b[at - 1] != 0:
                continue
            end = self.b.find(b'\0', at, at + 129)
            if end > at and all(32 <= c < 127 for c in self.b[at:end]):
                return self.b[at:end].decode('ascii')
        return None

    def pointer(self, field):
        """The object an object pointer at a field points to (its offset), or None."""
        if field in self.glob:
            sec, dst = self.glob[field]
            if sec != self.data_i:
                raise RigError('the pointer at %d points out of the data section' % field)
            return dst
        if field in self.local:
            return self.local[field]
        if struct.unpack_from('<Q' if self.ptr == 8 else '<I', self.b, self.base + field)[0] == 0:
            return None
        raise RigError('the pointer at %d has no fixup' % field)

    def array(self, field):
        """(where the elements start, how many) of the hkArray at a field."""
        size = struct.unpack_from('<i', self.b, self.base + field + self.ptr)[0]
        if size == 0:
            return None, 0
        if field not in self.local:
            raise RigError('the array at %d (%d elements) has no fixup' % (field, size))
        return self.local[field], size

    def i16(self, at):
        return struct.unpack_from('<h', self.b, self.base + at)[0]

    def i32(self, at):
        return struct.unpack_from('<i', self.b, self.base + at)[0]

    def floats(self, at, n):
        return struct.unpack_from('<%df' % n, self.b, self.base + at)


def offsets(ptr):
    """The 2010.2.0 field offsets this reads, for 8 or 4 byte pointers."""
    p = ptr
    arr = p + 8                      # hkArray: pointer, size, capacity and flags
    ref = 2 * p if p == 8 else 8     # hkReferencedObject: vtable, size and flags, count
    sk = {'name': ref, 'parents': ref + p}
    sk['bones'] = sk['parents'] + arr
    sk['pose'] = sk['bones'] + arr
    sk['floats'] = sk['pose'] + arr
    sk['slots'] = sk['floats'] + arr
    bone = p * 2                     # hkaBone: name, lockTranslation, padding
    rag = {'bodies': ref, 'constraints': ref + arr, 'map': ref + 2 * arr, 'skeleton': ref + 3 * arr}
    mp = {'a': ref, 'b': ref + p, 'simple': ref + 2 * p}
    mp['chain'] = mp['simple'] + arr
    mp['unmapped'] = mp['chain'] + arr
    return sk, bone, rag, mp, arr


def read_hkx(b, say):
    pf = Packfile(b)
    say({'packfile': pf.version, 'fileVersion': pf.file_version, 'pointerBytes': pf.ptr,
         'objects': len(pf.objects)})
    for o in pf.order:
        say({'object': o, 'class': pf.objects[o]})
    sk, bone_size, rag, mp, _arr = offsets(pf.ptr)
    skeletons = {}
    for o in pf.order:
        if pf.objects[o] != 'hkaSkeleton':
            continue
        name = pf.string(o + sk['name']) or ''
        pat, pn = pf.array(o + sk['parents'])
        bat, bn = pf.array(o + sk['bones'])
        qat, qn = pf.array(o + sk['pose'])
        if not (pn == bn == qn):
            raise RigError('skeleton %r has %d parents, %d bones and %d poses' % (name, pn, bn, qn))
        bones = [pf.string(bat + i * bone_size) or '' for i in range(bn)]
        parents = [pf.i16(pat + 2 * i) for i in range(pn)]
        sat, sn = pf.array(o + sk['slots'])
        slots = [pf.string(sat + i * pf.ptr) or '' for i in range(sn)]
        skeletons[o] = (name, bones)
        say({'skeleton': name, 'bones': bn, 'floatSlots': slots})
        for i in range(bn):
            t = pf.floats(qat + 48 * i, 12)
            say({'skeleton': name, 'bone': i, 'name': bones[i], 'parent': parents[i],
                 'parentName': bones[parents[i]] if 0 <= parents[i] < bn else None,
                 't': [round(v, 4) for v in t[0:3]], 'r': [round(v, 5) for v in t[4:8]],
                 's': [round(v, 4) for v in t[8:11]],
                 'lockTranslation': bool(pf.b[pf.base + bat + i * bone_size + pf.ptr])})
    for o in pf.order:
        cls = pf.objects[o]
        if cls == 'hkaRagdollInstance':
            skel = pf.pointer(o + rag['skeleton'])
            if skel not in skeletons:
                raise RigError('the ragdoll at %d names no skeleton this read' % o)
            sname, sbones = skeletons[skel]
            rat, rn = pf.array(o + rag['bodies'])
            bodies = [pf.pointer(rat + i * pf.ptr) for i in range(rn)]
            mat, mn = pf.array(o + rag['map'])
            body_names = [pf.text_in(body) for body in bodies]
            say({'ragdoll': sname, 'bodies': rn, 'boneMap': mn})
            for i in range(mn):
                k = pf.i32(mat + 4 * i)
                say({'ragdoll': sname, 'bone': i, 'name': sbones[i] if i < len(sbones) else None,
                     'body': k, 'bodyName': body_names[k] if 0 <= k < len(body_names) else None})
        elif cls == 'hkaSkeletonMapper':
            a, b2 = pf.pointer(o + mp['a']), pf.pointer(o + mp['b'])
            if a not in skeletons or b2 not in skeletons:
                raise RigError('the skeleton mapper at %d names skeletons this did not read' % o)
            an, abones = skeletons[a]
            bname, bbones = skeletons[b2]
            sat, sn = pf.array(o + mp['simple'])
            cat, cn = pf.array(o + mp['chain'])
            uat, un = pf.array(o + mp['unmapped'])
            unmapped = [pf.i16(uat + 2 * i) for i in range(un)]
            say({'mapper': [an, bname], 'simple': sn, 'chain': cn,
                 'unmapped': [abones[i] if 0 <= i < len(abones) else i for i in unmapped]})
            for i in range(sn):
                ia, ib = pf.i16(sat + 64 * i), pf.i16(sat + 64 * i + 2)
                say({'mapper': [an, bname], 'a': abones[ia] if 0 <= ia < len(abones) else ia,
                     'b': bbones[ib] if 0 <= ib < len(bbones) else ib})
    return pf


def read_nif(b, say):
    mn = _model_nodes()
    for row in mn.nodes(b):
        say(row)
    blocks, strings = mn.blocks_of(b)
    for kind, at, _size in blocks:
        if kind == 'NiStringExtraData':
            ni, vi = struct.unpack_from('<ii', b, at)
            say({'extra': strings[ni] if 0 <= ni < len(strings) else None,
                 'value': strings[vi] if 0 <= vi < len(strings) else None})


def read_file(path, say):
    with open(path, 'rb') as fh:
        b = fh.read()
    kind = 'hkx' if path.lower().endswith('.hkx') else 'nif' if path.lower().endswith('.nif') else None
    say({'file': path, 'kind': kind, 'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest()})
    if kind is None:
        raise RigError('neither an .hkx nor a .nif')
    if kind == 'hkx':
        read_hkx(b, say)
    else:
        read_nif(b, say)


def main(argv):
    if not argv:
        print('STOP. Name one or more skeleton.hkx or skeleton.nif files.')
        return 2

    def say(row):
        print(json.dumps(row))

    bad = 0
    for path in argv:
        try:
            read_file(path, say)
            say({'read': path, 'ok': True})
        except (RigError, ValueError, struct.error, IndexError, OSError) as e:
            say({'read': path, 'ok': False, 'why': str(e)})
            bad += 1
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
