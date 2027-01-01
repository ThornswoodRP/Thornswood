# Changing the collection

The collection on Nexus (7essxf) is written down in one record,
`records/collection.json`. A mod change is a pull request to that record.
Its check says yes or no with no key and nothing on Nexus touched, and
merging it drafts the revision on Nexus, holds the draft to the record and
publishes it (#5189). Nobody works out a `New-NexusRevision.ps1` line by hand
any more.

## Contents

- [What the record holds](#what-the-record-holds)
- [Adding a mod](#adding-a-mod)
- [A mod with an installer](#a-mod-with-an-installer)
- [Taking a mod out](#taking-a-mod-out)
- [Moving a mod to a new file](#moving-a-mod-to-a-new-file)
- [Changing the order or a rule](#changing-the-order-or-a-rule)
- [Two mods that put the same file](#two-mods-that-put-the-same-file)
- [What the check holds](#what-the-check-holds)
- [What the merge does](#what-the-merge-does)
- [After the publish](#after-the-publish)
- [Not done by the record yet](#not-done-by-the-record-yet)

## What the record holds

- `mods`: one line per Nexus file the collection installs, in modId then
  fileId order: `modId`, `fileId`, `name` (for people only), and `plugins`,
  the plugins that file puts in Data, spelled as the plugin list spells them.
  `choices` is only for a file whose archive has a FOMOD installer, when
  the change adds it or gives it new answers: its answers, written the way
  Vortex writes them in a collection (see "A mod with an installer"
  below). `dropPatch` is only for a
  file that moves and leaves patches of its old file behind
  (`New-NexusRevision.ps1 -DropPatch`).
  `deployAfter` is only for a file that puts a file another mod of the
  collection puts too: the fileIds of those mods, in order, whose copies
  this file's copies replace, as a mod rule "after" in Vortex says. See
  "Two mods that put the same file" below.
- `plugins`: every plugin of the collection in its load order: `name`,
  `master` and `light` (what the game reads it as), `masters` (what its
  header names), `after` (the collection's load-after rule for it), and
  `"enabled": false` only for a plugin the collection's own list leaves out,
  so it is installed but switched off. Revision 6 has two, `CBBE.esp` and
  `RaceMenuMorphsCBBE.esp`. The servers load both, and the launcher's plugin
  list switches them on, so a rule may name them. They come last, after
  every plugin of the list and in name order, because that is where the
  layout of a revision puts them, and the draft is held to the record in
  that order.
- `dropped`: the plugins the servers load that this change takes out, each
  with `name`, `mod` and `why` (why every form it added can go from a world
  that keeps running). Empty when nothing goes.
- `revision`: the newest published revision the record has followed. A
  change leaves it alone.

## Adding a mod

1. Read the mod's own Nexus page, Permissions and credits, in a browser,
   and add its reading to `records/collection-permissions.json` the way the
   entries there are written. The check refuses a mod with no reading, or one
   whose page does not allow it in a collection.
2. Add its line under `mods`, in modId order. The file id is the number in
   the file's download link on the mod's Files tab.
3. Read the file. This downloads it with the Nexus key on GitHub's runner
   and prints which installer Vortex runs for it, every plugin in it with
   its line for the record, and, for a FOMOD, every question it asks:

   ```
   pwsh scripts/release/Nexus-Run.ps1 -Line 'Read-NexusFile -Mod <mod> -FileId <file id>'
   ```

   With a plugin file already on the machine, its line alone:

   ```
   pwsh scripts/release/New-CollectionRecord.ps1 -Plugin <path to the plugin>
   ```

   Paste the line of each plugin the file puts in Data under `plugins`,
   where the plugin loads. A new plugin goes
   at the end of its own kind, so nothing the servers already load moves,
   and above the plugins switched off.
4. Fill in its `after`: at least the plugin right above it, so no two full
   plugins sit next to each other with nothing keeping them in that order.
5. Check it, and see what the merge will ask of Nexus:

   ```
   pwsh scripts/release/Check-CollectionRecord.ps1 -Base origin/main
   ```

## A mod with an installer

When Read-NexusFile says the file has a FOMOD script, the mod's line carries
`choices`, the answers the collection gives it, so Vortex installs it with
no dialog. They are written the way Vortex writes them in a collection, one
entry per step, each group of it, and the options picked in that group, by
their names exactly as Read-NexusFile prints them, with the idx it prints:

```
"choices": { "type": "fomod", "options": [{ "name": "<step>", "groups": [{ "name": "<group>", "choices": [{ "name": "<option>", "idx": 0 }] }] }] }
```

A group left out gets only what the script requires there: its required
options, every option of a select-all group, or the first option of a
select-exactly-one group. The plugins the mod puts in
Data are then the ones those answers install: the script's required files,
the options picked and the files its flags add. Only those go under its
`plugins`. `New-NexusRevision.ps1` runs the script with the answers before
it drafts (the same code that lays the draft out), and refuses the draft
when the plugins it gets are not the ones named.

The revision does not carry the answers as the record writes them. Vortex
writes a FOMOD mod's answers on the mod it installed as every step of the
script, hidden ones too, every group of each step, and what is selected in
it, and it counts the mod as the collection's only when the entry's answers
equal those exactly. Revision 7 carried Improved Eyes' answers as the record
named them, three steps and only the groups picked, so Vortex never matched
the copy it installed and put in a second one (#5531). So the draft runs the
script with the record's answers and the entry carries what that run
selects, in Vortex's form. Writing them that way in the record too keeps the
record and the revision the same, and Read-NexusFile prints every step and
group to write.

Choices go with a file the change adds. A file the collection already has
keeps the answers the published revision gave it, unless its line gives
other answers: then the merge gives the file those answers
(`New-NexusRevision.ps1 -Answers`), and they have to put in Data the same
plugins.

## Taking a mod out

Take out its line under `mods`, its plugins under `plugins`, and every
`after` that names them. When the servers load one of its plugins, add it
under `dropped` with why it can go. A whole file goes or stays: taking out
some of a file's plugins is refused, because Nexus installs the whole file.
A mod the collection carries as two files (Engine Fixes, its main file and
its preloader) can lose one of them: take out that file's line alone, and
the publisher takes that one entry out by its file id
(`New-NexusRevision.ps1 -RemoveFile`, #7524).

A file whose entry lists the files it installs (see "Listing the files of a
patched mod" below) is the exception: it carries no installer answers to
change, so a patch its installer put in for a mod that goes (Embers XD's for
Capital Windhelm Expansion) comes off by its line. Take the patch out of the
file's `plugins`, with its line under `plugins`, and the publisher takes it
off the entry's list and off the plugin list
(`New-NexusRevision.ps1 -DropPlugin`, #9569). A plugin taken out takes its
own load rule with it. A rule of a plugin that stays and names one that goes
is changed in the same record, by that plugin's `after`.

## Moving a mod to a new file

Change its `fileId`, and its plugins if the new file brings others. Name
under `dropPatch` any patch of the old file that has to go with it. A mod the
collection carries as more than one file can move one of them the same way:
the files both keep are matched, so the publisher knows which file moves and
names it (`New-NexusRevision.ps1 -Mod <mod>:<its file id now>`, #9569).

### A fresh tag for every mod that changes

Vortex writes an entry's reference tag on the mod it installs from it, and
looks for the entry's mod by that tag first. So the publisher gives a mod it
keeps a new tag, and moves its tagged ordering references with it, whenever
the revision changes what that mod installs: its file, its file list, its
installer answers or its patches (#10138). Keeping the tag over a new file
would let Vortex accept the old download (#6449). Keeping it over a new file
list leaves two copies with one tag in Vortex, the old one switched off, and
Vortex then calls the whole collection incomplete although every mod is
installed and on.

### Repairing a published reference tag

When the files already match the record but an earlier revision reused an
old archive's tag, the collection-record workflow can publish an identity
repair. Its `refresh_tag` input names the existing Nexus mod numbers, separated
by commas. Leave `whatif` on to build the repair without writing to Nexus;
run with it off to publish. This mode refuses any other pending record change.

The downloaded draft must change only those reference tags and their ordering
references, apart from the page text supplied by its record. A failed check
discards the draft. Files, installer answers and plugin indices stay the same.
The records and release then follow the new revision in the usual way.

### Listing the files of a patched mod

Vortex applies the collection's patches, such as a plugin's light flag, only
to a copy it installs while it installs the collection. When an entry does
not list its files, Vortex 1.15 and older take a copy of the same Nexus file
somebody already had as the collection's, and that copy keeps its author's
plugin (#6888). An entry that lists its files, each with the md5 of the
archive's copy, is never matched by a copy installed elsewhere, so Vortex
installs and patches its own.

The collection-record workflow's `replicate` input names the patched entries
by the Nexus file id each installs, separated by commas: a file id, because
a mod can have two entries. For each, the publisher runs the
entry's installer with its own answers and lists the files it installs; the
list takes the place of the answers. Leave `whatif` on to build it, and run
with it off to publish. Like a tag repair, it refuses any other pending
record change, and the downloaded draft must change only those entries. The
layout is held to the record, so the files and plugins stay the same.

A patch is refused on an entry with no list, so a new light flag on such an
entry comes with its `-Replicate` in the same run. People who already have a
listed mod from an older revision get it installed once more when they
update the collection. The publisher does not move an entry with a list to
a new file, as it does not move one with installer answers.

## Changing the order or a rule

Change the plugin's `after`, or move its line. The check refuses an order a
rule breaks, a rule that goes round with the order the game sets, and a full
plugin the servers load that moves to another place. Changing those indices
requires a migration that preserves existing characters and saved data.

## Two mods that put the same file

Where two mods put the same file, Vortex keeps the copy of the one that
deploys last, and a mod rule says which that is. Without one, which copy is
kept depends on Vortex's own state, so the lay-out of the draft stops and
names each pair, with each file they share and whether its copies are the
same in each mod or differ. Give the mod whose copies should be kept a `deployAfter`
with the other's fileId. A mod meant to patch another deploys after it, as
its page says; for a pair where either copy would do something different,
the choice is Patrick's. The publish adds the rule to the revision
(`New-NexusRevision.ps1 -ModRule`), and the draft is held to it. The record
also names every rule the published revision has, and a publish does not
take a rule out: one the record leaves out stops it before anything is
drafted.

## What the check holds

`Check-CollectionRecord.ps1`, run by `tests/test-5189-collection-record.ps1`
in the gate, reads only the repository:

- the record's own shape: every plugin put in Data by exactly one file, and
  each plugin's facts as its name allows;
- the load order: every rule names a plugin the list enables, the list keeps
  every rule, no rule loops with the game's order, and a chain of rules holds
  every full plugin under the one above it;
- each mod's page reading (`collection-permissions.json`);
- the servers: a plugin they load that the record takes out is under
  `dropped`, and each remaining full plugin keeps its index;
- the record and `records/collection-plugins.json` name the same revision;
- the publish itself: the change the merge asks of Nexus, run by the
  publisher's own `nexus-collection.js` on the published revision's
  `collection.json`, which `records/collection-published.json` keeps. What
  the publish would stop on (a new plugin with no load-after rule or one
  that misses the end of the list, a rule to a plugin the revision does not
  install, a mod carried as two files taken out by its number) stops the
  pull request. What only the mods' own archives say (their md5, their
  installers' files) is still checked by the merge. A
  `collection-published.json` of another revision than the record's is a
  NO; with none, the check says so and does not run the change.

It also says, without failing, which plugins the change adds and takes out,
and which of them the Last plugin's recipe reads.

## What the merge does

`.github/workflows/collection-record.yml` runs
`scripts/release/Publish-CollectionRecord.ps1` on main with the Nexus key:

1. the record passes its check and names the revision Nexus has published;
2. the published revision and the record give the change; no change, and
   it stops with nothing written;
3. `New-NexusRevision.ps1` drafts the next revision with all of it;
4. `Install-NexusRevision.ps1` lays the draft out. It keeps each mod's
   archive in its download cache on the runner, one folder per Nexus file
   id (`%LOCALAPPDATA%\Thornswood\nexus-cache`, or
   `~/.cache/thornswood/nexus-cache` off Windows). Once it has every archive
   the draft lists, it takes the folders of other file ids out, so the cache
   holds one revision's archives and no more;
5. the record that layout makes, read from each plugin's own header, is held
   to the merged record. Where they part the draft is discarded and the run
   stops, naming each difference;
6. the publisher saves the draft's `collection.json` and checks the mod
   and file IDs against the record. Before publishing it checks the archive
   and `collection.json` against the layout. It then reads the published
   revision number and ID back from Nexus. The workflow uploads the records
   and checks the board only if both match the draft.

To see what a merge would do without writing anything to Nexus, run the
workflow by hand with "whatif" left on.

### Main and Dev have a collection each

Every step above is on the Dev collection, the one `records/collection.json`
names in `dev` (#7193). So a merged change is offered by Vortex to Dev's
testers alone, and main's testers never see a revision before main runs it.
Main's collection, 7essxf, takes the revision when main is promoted to a
build on it: once Patrick approves the promotion, `promote-main.yml` copies
each revision 7essxf does not have yet from Dev
(`scripts/release/Promote-Collection.ps1`, which runs
`Copy-NexusRevision.ps1`), before main's launchers or the live server are
told of the build.

The records keep 7essxf's numbers. Dev's revision is the records' revision
less `dev.offset`, so with an offset of 12, Dev's revision 1 is revision 13
in every record, load order, Release and page. A Release's signed manifest
names both (`collectionRevision`, and `devCollection` with Dev's slug and
number), and a dev launcher holds an install to Dev's and opens Dev's page.

## After the publish

The records follow the new revision in a pull request of their own, which
`.github/workflows/collection-published.yml` opens when the publish ends
(#9937). `scripts/release/New-PublishedRecords.ps1` moves them together, from
the run's `collection-record` artifact, and says what each is made from:
`collection-plugins.json`, `collection-dropped.json` (from the record's
`dropped`), `collection-permissions.json`, `collection-page.json`,
`collection-modlist.wabbajack`, `collection-published.json` (the published
revision's own `collection.json`, which the check of the next change runs
on), `load-order.json`, the record's `revision`, in 7essxf's numbers, and the
two pages that name the newest revision. A change merged since and not yet
published stays in the record. Read the collection page's text again in that
pull request, and say on [COLLECTION-REVISIONS.md](COLLECTION-REVISIONS.md)
why the revision was made. The job gives only its counts.

A server can stop loading a plugin before the collection removes it. If the
current server record gives that plugin a `becomes` exchange, the records
keep the reviewed exchange and its reason when the published revision
removes the plugin. Both the check before drafting and the check before
writing the records require one removal for each staged plugin still in
the published collection. The mod number and file must match the saved
Nexus revision. A published file cannot add an exchange. The deployment
applies it only when a server first drops that plugin.

That pull request merges on Patrick's Main card. It changes
`records/collection.json`, so its merge publishes a change the record already
holds past the new revision, and the pull request says when there is one.

The records merge starts the content build on the box, including the Last
plugin. The Dev release names the revision once the build passes.

If the board check fails after the upload, the publish summary says so.
The scheduled **Collection revision check** retries it. To retry sooner,
run `collection-revision.yml` on `main`. The records pull request can
still open while the board check waits.

On a tester's machine, the launcher's collection card opens Vortex straight
at that revision through Nexus's own link, when Vortex is what answers
Nexus links there, and the revision's page otherwise. When Vortex is done
the card comes down by itself and Scan and Fix run (#5200).

## Not done by the record yet

- Switching a plugin's light flag, or switching a plugin off: the draft is
  not made from these, so the merge discards a draft that would need them.
