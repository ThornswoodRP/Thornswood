# scripts/mods/content_records

The records of `Thornswood-Content.esp`, a file for each topic. [Add-ContentRecords.py](../Add-ContentRecords.py) reads every `.py` file here, in the order of their names, and writes what they make. A new topic is a new file, so two pull requests that each add one change no line in common.

A topic made from its own numbers has `records(c)`, where `c` is `Add-ContentRecords.py`: its helpers (`c.misc`, `c.cobj`, `c.acti`, `c.bench`, `c.kywd`, `c.own_record`) and its numbers (`c.IRON_INGOT`, `c.FORGE_KEYWORD`):

```python
"""The spoon (#1234). Why it is here, who makes it, and what was measured."""

SPOON = 0x0001C9FE   # Skyrim's Wooden Spoon (MISC), read out of Skyrim.esm


def records(c):
    edid = 'ThornswoodRecipeSpoon'
    return [c.cobj(c.own_id(edid), edid, [(c.FIREWOOD, 1)], SPOON, c.WOODWORKING_KEYWORD)]
```

- **The form id** is `c.own_id('<editor id>')`, never a number. It is worked out from the editor id and stays the same for good ([content_ids.py](../content_ids.py)). A table that has to name it gets it from `python3 scripts/mods/content_ids.py ThornswoodRecipeSpoon`, which prints it as `...:Thornswood-Content.esp`. An editor id that changes later gets a row in [content-ids.json](../content-ids.json) with the id it had.
- **The editor id** starts with `Thornswood`.
- **The plugin's description** needs nothing: it is made from the types of record the plugin holds (`KINDS` in `Add-ContentRecords.py`).

Two more names a topic can have:

- `master_records(c, masters_dir, plugin_masters)`, for records copied out of the game's own files, which are only on the box. List their editor ids in `MASTER_RECORDS = ('Thornswood...',)`, since a pull request's checks have no game to read them from.
- `STATIONS = {'ThornswoodCrafting...': 'spoon benches'}`, the editor ids of records that `game/data/station-sites.json` may place, with the words the build log counts them by.

`node tests/test-content-form-ids.js` holds the ids: none is taken twice, picked by hand or changed. It needs no game, so it runs on every pull request here and again in the merge queue on the merge of all that wait.
