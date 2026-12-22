"""
Build-HandLoops.py

Writes the list of Skyrim's one-handed weapons each launcher puts a left-hand
belt loop into (#9742): launcher\\app\\FromGameLoopList.cs, and the same paths
into scripts\\release\\Ship-Rules.ps1, which keeps them out of every pack.
launcher\\app\\FromGameLoops.cs says why a model needs one and makes it.

The list names each model, the archive it is in, and the size and sha256 of
the file it is made from and of the one it must come out as. No model is read
here: the numbers are what List-HandLoops.py printed on the box.

    pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister HandLoops' > game.txt
    python scripts/mods/Build-HandLoops.py game.txt

The reading covers every model a one-handed weapon of the load order wears.
One that the box has in no archive is a mod's. Those are their authors' files,
so the launcher leaves them alone and this only counts them. One that
hand_loops.py refuses stops this, by name, because it would be left out
without a word.
--check writes nothing and exits 1 when the files are not what it would write.
"""

import argparse
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
LIST = os.path.join(ROOT, 'launcher', 'app', 'FromGameLoopList.cs')
RULES = os.path.join(ROOT, 'scripts', 'release', 'Ship-Rules.ps1')
HEAD = '''// Written by scripts\\mods\\Build-HandLoops.py from what List-HandLoops.py read on
// the box. Run it again rather than editing this: an edit here fails the
// launcher's byte for byte check (#9742).
using System;
using System.Collections.Generic;

namespace Thornswood
{
    /// <summary>
    /// Skyrim's one-handed weapons' models FromGameLoops.cs puts a left-hand belt
    /// loop into. On its own, so OwnGame can know their paths without the code
    /// that makes them.
    /// </summary>
    public static class HandLoopList
    {
        /// <summary>path | Skyrim's archive | size and sha256 it is made from | size and sha256 it comes out as</summary>
        public static readonly string[] Rows =
        {
'''
TAIL = '''        };

        /// <summary>Their paths under the game folder.</summary>
        public static readonly string[] Files = Array.ConvertAll(Rows, delegate(string row) { return row.Substring(0, row.IndexOf('|')); });

        static readonly HashSet<string> files = new HashSet<string>(Files, StringComparer.OrdinalIgnoreCase);

        public static bool Has(string rel) { return files.Contains(rel); }
    }
}
'''


class Stop(Exception):
    pass


def rows_of(path):
    """The JSON lines of a reading, whatever the run that made it said around them."""
    out = []
    with open(path, encoding='utf-8-sig') as fh:
        for line in fh:
            at = line.find('{"model":')
            if at >= 0:
                out.append(json.loads(line[at:]))
    if not out:
        raise Stop('%s has no line List-HandLoops.py prints for a model.' % path)
    return out


def under_meshes(model):
    """A model's path under meshes, as the game looks it up."""
    m = model.replace('/', '\\').lstrip('\\')
    return re.sub(r'(?i)^(?:data\\)?meshes\\', '', m)


def listed(reading):
    """The rows of the list, by path, and how many have no loop, are a mod's
    or are refused (the last by name)."""
    rows, none, mods, bad = {}, 0, 0, []
    for r in rows_of(reading):
        model = under_meshes(r['model'])
        if 'none' in r:
            none += 1
        elif 'missing' in r:
            mods += 1
        elif 'refused' in r:
            bad.append('%s: %s' % (model, r['refused']))
        elif not re.match(r'(?i)^Skyrim - Meshes\d\.bsa$', r['read']):
            bad.append('%s was read from %s, which is not an archive of Skyrim\'s models' % (model, r['read']))
        else:
            rows['Data\\meshes\\' + model] = (r['read'], r['bytes'], r['sha256'], r['madeBytes'], r['madeSha256'])
    return rows, none, mods, bad


def list_text(rows):
    out = [HEAD]
    for path in sorted(rows, key=str.lower):
        out.append('            @"%s|%s|%d|%s|%d|%s",\n' % ((path,) + rows[path]))
    return ''.join(out) + TAIL


def rules_text(text, rows):
    paths = sorted(rows, key=str.lower)
    body = '$ShipMadeGameLoops = @(\n%s\n)' % ',\n'.join("    '%s'" % p.replace("'", "''") for p in paths)
    text, n = re.subn(r'(?ms)^\$ShipMadeGameLoops = @\(\n.*?^\)', lambda m: body, text)
    if n != 1:
        raise Stop('Ship-Rules.ps1 has no $ShipMadeGameLoops to write.')
    return text


def put(path, text, check):
    had = None
    if os.path.exists(path):
        with open(path, encoding='utf-8', newline='') as fh:
            had = fh.read()
    crlf = had is not None and '\r\n' in had
    if had is not None and had.replace('\r\n', '\n') == text:
        print('  ok       ' + os.path.relpath(path, ROOT))
        return True
    if check:
        print('  DIFFERS  ' + os.path.relpath(path, ROOT))
        return False
    with open(path, 'w', encoding='utf-8', newline='') as fh:
        fh.write(text.replace('\n', '\r\n') if crlf else text)
    print('  wrote    ' + os.path.relpath(path, ROOT))
    return True


def main():
    ap = argparse.ArgumentParser(description='Write the list of weapons the launcher puts a left-hand belt loop into.')
    ap.add_argument('reading', help='what List-GameData -Lister HandLoops printed')
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--list', default=LIST)
    ap.add_argument('--rules', default=RULES)
    args = ap.parse_args()
    try:
        rows, none, mods, bad = listed(args.reading)
        for b in bad:
            print('  ' + b)
        if bad:
            raise Stop('%d model(s) cannot be listed, above. Nothing was written.' % len(bad))
        if not rows:
            raise Stop('No weapon in %s has a loop.' % args.reading)
        with open(args.rules, encoding='utf-8', newline='') as fh:
            rules = rules_text(fh.read().replace('\r\n', '\n'), rows)
    except (Stop, OSError, ValueError, KeyError) as e:
        print('STOP. %s' % e)
        return 1
    print('%d model(s) with a loop. %d have none, and %d are a mod\'s and are left as they are.' % (len(rows), none, mods))
    ok = [put(args.list, list_text(rows), args.check), put(args.rules, rules, args.check)]
    return 0 if all(ok) else 1


if __name__ == '__main__':
    sys.exit(main())
