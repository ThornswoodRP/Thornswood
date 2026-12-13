"""The layout every content builder gives a page it writes (#6103).

The same layout as scripts/dev/DocSections.js, for the Python builders: a
long table or list is split under its own ### headings, so no stretch of the
page runs past GAP lines without one, and a page over LONG lines opens with
a ## Contents that links every ## heading. tests/test-6103-built-contents.js
holds the two to the same output, and tests/test-4336-long-docs-contents.js
holds the pages to the two numbers.

    from doc_sections import layout
    path.write_text(layout(page), encoding='utf-8', newline='\\n')
"""
import re

LONG = 300   # a page over this many lines has a ## Contents
GAP = 150    # no stretch longer than this without a heading
CHUNK = 120  # rows under one ### heading, so a part stays under GAP

_LINK = re.compile(r'\[([^\]]*)\]\([^)]*\)')
_HEADING = re.compile(r'^(#{1,6})\s+(.*?)\s*#*\s*$')
_FENCE = re.compile(r'^\s*(```|~~~)')
_SEP = re.compile(r'^\|\s*:?-{3}')


def anchor_of(text, seen):
    """GitHub's anchor for a heading, as DocSections.js anchorOf."""
    a = _LINK.sub(r'\1', text.strip().lower())
    a = ''.join(ch for ch in a if ch.isalpha() or ch.isnumeric() or ch in ' _-').replace(' ', '-')
    n = seen.get(a, 0)
    seen[a] = n + 1
    return f'{a}-{n}' if n else a


def _name_of(line):
    if line.startswith('|'):
        return re.sub(r'^\|\s*', '', line).split('|')[0].strip().replace('`', '')
    return re.sub(r'^- ', '', line).split(' (')[0].strip().replace('`', '')


def _part_title(rows, at, parts):
    first, last = _name_of(rows[0]), _name_of(rows[-1])
    return f'{first}, part {at} of {parts}' if first == last else f'{first} to {last}'


def _split(lines):
    out = []
    i = 0
    fence = False
    level = 2
    while i < len(lines):
        line = lines[i]
        if _FENCE.match(line):
            fence = not fence
            out.append(line)
            i += 1
            continue
        if fence:
            out.append(line)
            i += 1
            continue
        h = re.match(r'^(#{1,6})\s', line)
        if h:
            level = len(h.group(1))
        table = line.startswith('|') and i + 1 < len(lines) and bool(_SEP.match(lines[i + 1]))
        bullet = line.startswith('- ')
        if not table and not bullet:
            out.append(line)
            i += 1
            continue
        head = [lines[i], lines[i + 1]] if table else []
        j = i + 2 if table else i
        rows = []
        while j < len(lines) and (lines[j].startswith('|') if table else lines[j].startswith('- ')):
            rows.append(lines[j])
            j += 1
        if len(rows) <= CHUNK:
            out.extend(head + rows)
            i = j
            continue
        parts = -(-len(rows) // CHUNK)
        size = -(-len(rows) // parts)
        for k in range(0, len(rows), size):
            part = rows[k:k + size]
            if out and out[-1] != '':
                out.append('')
            out += ['#' * min(max(level + 1, 3), 6) + ' ' + _part_title(part, k // size + 1, parts), '']
            out.extend(head + part)
            if k + size < len(rows):
                out.append('')
        i = j
    return out


def _contents(lines):
    hs = []
    fence = False
    for i, line in enumerate(lines):
        if _FENCE.match(line):
            fence = not fence
            continue
        if fence:
            continue
        m = _HEADING.match(line)
        if m:
            hs.append((len(m.group(1)), m.group(2), i))
    if any(level == 2 and text.lower() == 'contents' for level, text, _ in hs):
        return lines
    seen = {}
    two = []
    for level, text, _ in hs:
        a = anchor_of(text, seen)
        if level == 2:
            shown = _LINK.sub(r'\1', text)
            two.append(f'- [{shown}](#{a})')
    if not two:
        return lines
    block = ['## Contents', ''] + two + ['']
    if len(lines) + len(block) <= LONG:
        return lines
    at = next(i for level, _, i in hs if level == 2)
    return lines[:at] + block + lines[at:]


def layout(md):
    """The page as a builder writes it, with LF line endings."""
    end = md.endswith('\n')
    text = md.replace('\r\n', '\n')
    if end:
        text = text[:-1]
    return '\n'.join(_contents(_split(text.split('\n')))) + ('\n' if end else '')
