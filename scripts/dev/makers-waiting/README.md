# scripts/dev/makers-waiting

The items the world hands out or a recipe asks for that nobody makes or gathers yet, a file for each item. [Check-Makers.js](../Check-Makers.js) works out from the content which items those are, and fails on one with no file here. What is written here is the part it cannot work out: which open issue will give the item a maker, and why.

The file is named for the item's id, `<id>.<plugin>.json`, so the Hagraven Claw, `6b689:Skyrim.esm`, is `6b689.Skyrim.esm.json`:

```json
{
  "name": "Hagraven Claw",
  "issue": "#10302",
  "why": "the Wheel of Pain Amulet asks for one and nothing gives it yet"
}
```

- **An item gets a maker:** the same pull request deletes the item's file. The check fails on a file whose item has a maker now, or that nothing hands out or asks for any more.
- **An item loses its maker, or a new one comes with none:** add its file, with the open issue that will give it one.
- **A named unique, a quest item, or what Patrick has set apart as found only** (the Ancient Nord burial set) has `"exempt": true` in place of the issue, and why.

One file for each item and no list of them (#9900): two pull requests that settle different items change no file in common.
