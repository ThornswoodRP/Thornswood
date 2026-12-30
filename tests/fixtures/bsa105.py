"""
bsa105.py

A version 105 Bethesda archive made up for a harness, the shape
scripts/dev/bsa.py reads: names in it, nothing compressed. Imported by
tests/script-pack-split-cases.py, and run by tests/test-2754-revision-layout.ps1
to put an archive in a made-up mod (#9908):

    python tests/fixtures/bsa105.py <out.bsa> <folder>/<file>=<text> ...
"""
import os
import struct
import sys


def bsa105(folders):
    """A version 105 archive, names in it, nothing compressed: folders is
    [(folder, [(file name, bytes)])], the shape bsa.py reads."""
    folders = [(f, list(files)) for f, files in folders]
    file_count = sum(len(files) for _f, files in folders)
    folder_names_len = sum(len(f) + 1 for f, _files in folders)
    names = b''.join(n.encode('ascii') + b'\x00' for _f, files in folders for n, _d in files)
    head = 36
    recs = head + 24 * len(folders)
    blocks_len = sum(1 + len(f) + 1 + 16 * len(files) for f, files in folders)
    data_at = recs + blocks_len + len(names)
    out_recs, out_blocks, out_data = b'', b'', b''
    block_at = recs
    p = data_at
    for f, files in folders:
        # bsa.py finds a folder's block at its offset less the file names'
        # total length, as the game writes it.
        out_recs += struct.pack('<QIIII', 0, len(files), 0, block_at + len(names), 0)
        blk = bytes([len(f) + 1]) + f.encode('ascii') + b'\x00'
        for _n, d in files:
            blk += struct.pack('<QII', 0, len(d), p)
            out_data += d
            p += len(d)
        out_blocks += blk
        block_at += len(blk)
    header = b'BSA\x00' + struct.pack('<8I', 105, head, 3, len(folders), file_count,
                                       folder_names_len, len(names), 0)
    return header + out_recs + out_blocks + names + out_data


if __name__ == '__main__':
    out, specs = sys.argv[1], sys.argv[2:]
    folders = {}
    for spec in specs:
        path, text = spec.split('=', 1)
        folder, name = path.rsplit('/', 1)
        folders.setdefault(folder, []).append((name, text.encode('utf-8')))
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with open(out, 'wb') as fh:
        fh.write(bsa105(sorted(folders.items())))
