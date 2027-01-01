"""A journal bound into a book (#4566).

The welcome book already wears Skyrim's BasicBook06 cover and inventory art.
Keep its look and blank the pages. The server names each copy in the pack
and supplies its own pages when the reader opens it.
"""


def records(c):
    edid = 'ThornswoodWrittenBook'
    return [c.clone(c.welcome_book(), c.own_id(edid), edid, sets={
        b'FULL': c.zstr('Written Book'),
        b'DESC': c.zstr(''),
    })]
