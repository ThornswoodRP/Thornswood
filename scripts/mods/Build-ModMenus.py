"""
Build-ModMenus.py

Writes launcher\\app\\FromGameModMenus.cs: Thornswood's edits to the menus of
four of the collection's mods, as the bytes that change, so the launcher can
make the edited menus on each machine from that machine's own copy of those
mods (#3113, #3127), the way it makes the main menu from the game's (#2827).

    Data\\Interface\\skyui\\config.txt         SkyUI's item lists
    Data\\Interface\\skyui\\itemcard.swf       SkyUI's item card
    Data\\Interface\\hudmenu.swf               SkyHUD's HUD
    Data\\Interface\\AHZHudInfo.swf            moreHUD's HUD widget, and its
    Data\\Interface\\exported\\AHZHudInfo.swf  copy under exported
    Data\\Interface\\quest_journal.swf         SkyUI's journal (#3127)
    Data\\Interface\\inventorymenu.swf         SkyUI's mapped inventory close (#6721)
    Data\\Interface\\racesex_menu.swf          RaceMenu's character creation menu (#7087)
    Data\\meshes\\actors\\character\\FaceGenMorphs\\RaceMenu.esp\\sliders\\human.ini
                                              its extra face sliders (#10406)

WHY

An item on Thornswood has no gold price: "What it sells for is the price a
person posts" (docs\\systems\\professions.md, docs\\GAME-SYSTEMS.md). Patrick, 21 Oct
2026, on the report page: "this is an RP server and the gold prices listed dont
even matter also one of the things was supposed to remove the listed prices
entirly". Measured 21 Oct from the collection's own archives (revision 4: SkyUI
file 749043, SkyHUD 61422, moreHUD 803483), every place an item's built-in gold
value is drawn, and what draws it:

  1. The Value and V/W columns of every item list: inventory, container,
     barter, gift, and the crafting menus (Crafting Categories' smithing menu
     reads the same file). SkyUI's interface\\skyui\\config.txt names them in
     each view's columns line.
  2. VALUE and its number on the item card under every one of those lists.
     SkyUI's interface\\skyui\\itemcard.swf places a "$VALUE" label and the
     ItemValueText field on each kind of card (weapons, apparel, potions,
     ingredients, books, misc and the rest).
  3. VALUE and its number under the name when somebody looks at an item lying
     in the world. The engine hands the HUD the item's value (aCost) and
     SkyHUD's interface\\hudmenu.swf, which wins over SkyUI's because SkyHUD.esp
     loads later, writes it into RolloverInfoText in SetCrosshairTarget.
  4. moreHUD's V/W, appended to that same line. Its plugin reads the last two
     numbers of the line as weight and value, so with the value gone it would
     divide the damage or armour by the weight. Its widget,
     interface\\AHZHudInfo.swf, turns it on from the AHZShowVW setting in
     updateSettings.

QuickLoot's Val and V/W columns are the fifth; they are a setting, not a menu
edit (game\\ours\\Data\\SKSE\\Plugins\\QuickLootIE.json).

THE JOURNAL'S SYSTEM PAGE (#3127). Patrick: "remove all of the vanilla Skyrim
GUI menus and pieces we don't use, such as the vanilla help". Escape opens the
Journal Menu at its System page, and the movie the game draws for it is
SkyUI's interface\\quest_journal.swf (SkyUI_SE.bsa): no other archive or loose
file of the collection has one, so it wins over Skyrim - Interface.bsa's.
Measured 26 Oct from SkyUI file 749043: SystemPage.onLoad pushes Quick Save,
Save, Load, Settings, Mod Configuration, Controls, Help and Quit, and two more
are put in at the fourth place, Creations (SetShowMod, when the game says so)
and Installed Content (startPage, on a game at 1.1.26 or later). Four of them
do nothing on Thornswood and two are worse than nothing: a character lives on
the server, not in a save, so Quick Save and Save write a file nothing reads
and Load leaves the world for a save the server never heard of; Help is
Skyrim's own help, which the help panel (F7) replaced (#1633); Creations and
Installed Content are the Creation Club's store, and Thornswood is Special
Edition plus the four free Creation Club plugins every copy has. Mod
Configuration went on 16 Dec 2026 (#9209): Patrick decided that nobody, staff
included, opens or changes a mod's settings, and that the server sets them.
Settings, Controls and Quit stay. The page finds each
entry by its text (UpdateIndices), so an entry that is never put in has no
index, and no press can reach its action. The game itself still asks for
those entries: each time the journal opens, UpdateSystemButtons hands it
every entry by its index, and the game writes "disabled" into each one, so
each entry taken off is handed over as an empty object of its own.

WHAT EACH EDIT IS

  config.txt      valueColumn, valueWeightColumn, alchValueColumn and
                  alchValueWeightColumn come out of every views.*.columns line.
                  The columns' own definitions stay; no view names them.
  itemcard.swf    every PlaceObject of a "$VALUE" label and of ItemValueText is
                  taken out, in every frame. ItemCard's own script already asks
                  whether ItemValueText is there before it writes to it.
  hudmenu.swf     the test before the value is written, "if (aCost !=
                  undefined)", is made to fail always: the push of aCost
                  becomes a push of true, and the second Not a ToNumber, so the
                  If always jumps past the block. Same length, nothing moves.
  AHZHudInfo.swf  "showValueToWeight = showValueToWeightValue >= 1" reads false
                  in place of the setting, so it is always false. Same length.
  quest_journal   onLoad jumps over the three pushes of Quick Save, Save and
                  Load, and over the pushes of Mod Configuration and Help, where each block's first
                  push was; SetShowMod stores false in place of what the game
                  says, so Creations is never put in; startPage jumps over the
                  block that puts in Installed Content. Same length, and every
                  jump lands on the action after the block, so nothing moves.
                  UpdateSystemButtons hands the game, in SetSaveDisabled, a
                  new empty object in the places of Quick Save, Save, Load and
                  Help, where it handed entryList[IDX_...]: the game sets
                  "disabled" on every object in that array without checking
                  it is one, and crashed on the undefined an entry that is not
                  there gives (31 Oct 2026). Any entry taken off the page has
                  to be handed over this way too.

Each edit is checked for what it must find (how many places, which bytes) and
stops when the mod's file is not the one it was written for. The recipe pins
each source by sha256, so a new release of one of these mods makes nothing
until this is run again against it, and the launcher says which file differs.

Then each file is made the way the launcher makes it (the edits applied, a
movie packed again with zlib level 6, which FromGameDeflate.cs does to the
bit), and its sha256 goes in the recipe.

THE CREATION MENU (#7087). Patrick, 27 Nov 2026, of RaceMenu: "remove all of
those 4 buttons at the top players will only have access to Sliders", "remove
the All category", the MAKEUP and paint categories are empty "so don't even
show those categories", and many categories "Overlap", "Do the same things",
"Repeat", "Duplicate", "Do nothing". Measured 27 Nov from RaceMenu SE 0.4.20's
interface\\racesex_menu.swf (RaceMenu.bsa) and the collection's scripts:
  - The tabs: ModeSwitcher.onLoad makes Sliders, Presets and Camera, and
    InitExtensions makes Sculpt when skee64.ini turns sculpting on.
  - ALL: RaceMenu.onLoad puts it first and presses it; it is every slider of
    every category in one list, so each slider is in it twice.
  - COLORS: SetCategoriesList adds it after the game's own categories; each
    colour slider (ChangeTintingMask, ChangeMaskColor, ChangeHairColorPreset)
    is given its flag on top of its own part of the face or body, so all of
    them are twice again. MAKEUP and BODY, HAND, FOOT and FACE PAINT are added
    there too.
  - BODY SCALES, CATEGORY BEAST and CATEGORY CAMERA come from Papyrus
    (RaceMenuPlugin in RaceMenu.bsa, and XPMSE's RaceMenuPluginXPMSE, Beast and
    Camera scripts): Height, Head, breasts, glutes, biceps, seven weapon
    scales, about fifty of XPMSE's bone scales, the tail and the camera. Each
    is a NiOverride scale or move on a bone of the person's own character in
    the person's own game. The server keeps eleven fields of a body
    (Appearance.h; BODY SHAPE in game\\gamemode\\cuffs.ts) and none of these,
    so nobody else sees them and they are gone the next time the person plays.
    Height stays by Patrick's rule of 28 Sep ("height and weight stay").
  - Sculpt and the paints are NiOverride too, and the same is true of them.
The slider page opens on RACE and rebuilds the list whenever the game sends
its categories. The game's own categories stay in order. Height is the
only Papyrus slider, in BODY beside Weight. Each native color slider is
listed once (#8018): skin tone in BODY and hair color in HAIR (#9531), war
paint under PAINTS, the face's other tints under COLORS. NiOverride
overlay slots are not part of the multiplayer appearance record.
THE EXTRA FACE SLIDERS (#10406). RaceMenu.esp's sliders\\human.ini in
RaceMenu.bsa lists the sliders RaceMenu adds past Skyrim's own, a line each:
name=category,kind,low shape,high shape or name=category,Preset,shape,count.
Measured 27 Dec 2026 against every shape file the collection has: for men,
CME_EyesType, CME_LipType, CME_NoseType, ECE_EarShape and CME_ForeheadFix name
shapes that are in no men's file, and so does the low half of
CME_JawBackForward (RM_JawBack), so moving them changes nothing; for women
RANs_Age is listed twice, under the face and the head. Those lines come out,
and the jaw slider keeps the half it has.

insert_actions recalculates the branches and function lengths affected by
new actions and every edited tag is checked again.

Usage, with the collection's archives in a Data folder (read, never written):
    python scripts/mods/Build-ModMenus.py --data <Data>           write the recipe
    python scripts/mods/Build-ModMenus.py --data <Data> --check   say whether it is what this writes
    --recipe <file>   where the recipe goes (default launcher\\app\\FromGameModMenus.cs)
With no copy of the collection, one menu at a time from its file on Nexus
Mods (#9531). It runs main's copy of this script, so an edit is merged first:
    pwsh scripts/release/Nexus-Run.ps1 -Line 'Read-NexusFile -Mod 19080 -FileId 743640 -Movie RaceMenu.bsa/interface/racesex_menu.swf -Functions RaceMenu.SetSliders -Made'
    python scripts/mods/Build-ModMenus.py --take <what it printed, in a file>
Exit 1 when a check fails or a file cannot be read. Plain Python: RaceMenu.bsa
is LZ4 packed, and scripts\\dev\\bsa.py reads that without any module.
"""

import argparse
import hashlib
import json
import os
import re
import struct
import sys
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, '..', '..'))
RECIPE = os.path.join(REPO, 'launcher', 'app', 'FromGameModMenus.cs')
DATA = 'C:\\Thornswood\\Game\\Data'


# ------------------------------------------------------------------ archives

def read_archive(path, want):
    """The file at want (folder\\leaf, any case) in a version 105 archive, unpacked."""
    with open(path, 'rb') as f:
        h = f.read(36)
        if h[:4] != b'BSA\x00' or struct.unpack_from('<I', h, 4)[0] != 105:
            raise SystemExit('STOP. %s is not a Skyrim Special Edition archive.' % path)
        foff, flags, nfold, nfile, lfold, lfile = struct.unpack_from('<IIIIII', h, 8)
        if flags & 3 != 3:
            raise SystemExit('STOP. %s does not carry its folder and file names.' % path)
        f.seek(foff)
        counts = [struct.unpack('<QIIQ', f.read(24))[1] for _ in range(nfold)]
        recs = []
        for c in counts:
            n = f.read(1)[0]
            folder = f.read(n)[:-1].decode('latin-1')
            for _ in range(c):
                _, size, off = struct.unpack('<QII', f.read(16))
                recs.append((folder, size, off))
        names = f.read(lfile).split(b'\x00')
        for (folder, size, off), leaf in zip(recs, names):
            if (folder + '\\' + leaf.decode('latin-1')).lower() != want.lower():
                continue
            packed = bool(flags & 4) ^ bool(size & 0x40000000)
            size &= 0x3FFFFFFF
            f.seek(off)
            if flags & 0x100:
                n = f.read(1)[0]
                f.read(n)
                size -= n + 1
            raw = f.read(size)
            if not packed:
                return raw
            sys.path.insert(0, os.path.join(REPO, 'scripts', 'dev'))
            from bsa import lz4_frame
            return lz4_frame(raw[4:])
    raise SystemExit('STOP. %s has no %s.' % (path, want))


# ---------------------------------------------------------------------- movies

def unpack(swf, what):
    """The whole movie uncompressed, its 8 byte header included."""
    if swf[:3] != b'CWS':
        raise SystemExit('STOP. %s is not a compressed SWF (it starts %r).' % (what, swf[:3]))
    d = zlib.decompressobj()
    body = d.decompress(swf[8:]) + d.flush()
    if d.unused_data or len(body) + 8 != struct.unpack_from('<I', swf, 4)[0]:
        raise SystemExit('STOP. %s does not unpack to the length its header says.' % what)
    return swf[:8] + body


def pack(plain):
    """zlib level 6, window 15, memory level 8, the default strategy: what
    FromGameDeflate.cs does, so the launcher makes these bytes."""
    c = zlib.compressobj(6, zlib.DEFLATED, 15, 8, zlib.Z_DEFAULT_STRATEGY)
    return b'CWS' + plain[3:8] + c.compress(plain[8:]) + c.flush()


def tags(b, o, end, what):
    """Each tag from o to end: (code, start, body start, end)."""
    out = []
    while o < end:
        cl = struct.unpack_from('<H', b, o)[0]
        code, n, h = cl >> 6, cl & 0x3F, 2
        if n == 0x3F:
            n, h = struct.unpack_from('<I', b, o + 2)[0], 6
        if o + h + n > end:
            raise SystemExit('STOP. %s has a tag that runs past its end.' % what)
        out.append((code, o, o + h, o + h + n))
        o += h + n
        if code == 0:
            break
    if o != end:
        raise SystemExit('STOP. %s goes on after its end tag.' % what)
    return out


def header_end(plain):
    nbits = plain[8] >> 3
    return 8 + (5 + 4 * nbits + 7) // 8 + 4


def place_character(b, s, body):
    """The character a PlaceObject2 (26) or PlaceObject3 (70) places, or None."""
    code = struct.unpack_from('<H', b, s)[0] >> 6
    f1 = b[body]
    o = body + (2 if code == 70 else 1) + 2
    if code == 70:
        f2 = b[body + 1]
        if f2 & 0x08 or (f2 & 0x10 and f1 & 0x02):
            o = b.index(0, o) + 1
    if not f1 & 0x02:
        return None
    return struct.unpack_from('<H', b, o)[0]


def edit_itemcard(plain):
    """Takes out every placement of a "$VALUE" label and of ItemValueText.
    Each sprite that loses one gets its length again, and so does the movie."""
    top = tags(plain, header_end(plain), len(plain), 'the item card')
    labels = set()
    for code, s, b0, e in top:
        if code == 37 and b'>$VALUE</font>' in plain[b0:e]:
            labels.add(struct.unpack_from('<H', plain, b0)[0])
    if not labels:
        raise SystemExit('STOP. The item card has no "$VALUE" label, so it is not the card this edit was written for.')
    edits, cut = [], 0
    gone = {'label': 0, 'field': 0}
    for code, s, b0, e in top:
        if code != 39:
            continue
        drop = []
        for c, ss, sb, se in tags(plain, b0 + 4, e, 'a sprite of the item card'):
            if c not in (26, 70):
                continue
            if place_character(plain, ss, sb) in labels:
                gone['label'] += 1
                drop.append((ss, se))
            elif b'ItemValueText\x00' in plain[sb:se]:
                gone['field'] += 1
                drop.append((ss, se))
        if not drop:
            continue
        n = e - b0 - sum(se - ss for ss, se in drop)
        edits.append((s, b0 - s, struct.pack('<HI', (39 << 6) | 0x3F, n).hex()))
        edits += [(ss, se - ss, '') for ss, se in drop]
        cut += sum(se - ss for ss, se in drop) - (6 - (b0 - s))
    if gone['field'] < 10 or gone['label'] < 10:
        raise SystemExit('STOP. The item card had %d value labels and %d value fields to take out; the card this '
                         'edit was written for has at least ten of each.' % (gone['label'], gone['field']))
    edits.insert(0, (4, 4, struct.pack('<I', len(plain) - cut).hex()))
    return edits, '%d "$VALUE" labels and %d ItemValueText fields taken out' % (gone['label'], gone['field'])


def edit_once(plain, before, after, what):
    """The one place before is, changed to after, as the bytes that differ."""
    if len(before) != len(after):
        raise SystemExit('STOP. %s: an edit must keep the length.' % what)
    n = plain.count(before)
    if n != 1:
        raise SystemExit('STOP. %s: the bytes this edit changes are there %d times, not once, so it is not the file '
                         'it was written for.' % (what, n))
    at = plain.index(before)
    return [(at + i, 1, '%02x' % after[i]) for i in range(len(before)) if before[i] != after[i]]


# SetCrosshairTarget, at "if (aCost != undefined)": Push register14 (aCost),
# undefined; Equals2; Not; Not; If past the block that writes VALUE. Then the
# block's first push, register1 and "ValueTranslated", is matched too, so the
# bytes are the ones in front of the value and nowhere else. After: Push true,
# undefined; Equals2 (false); Not (true); ToNumber (1); If, which always jumps.
HUD_BEFORE = bytes.fromhex('960300040e03' '491212' '9d02003f00' '9605000401096201')
HUD_AFTER = bytes.fromhex('960300050103' '49124a' '9d02003f00' '9605000401096201')

# updateSettings: Push register1, "showValueToWeight", register11, 1; Less2;
# Not; SetMember. register11 (the setting) becomes false, and false < 1, so
# the Not stores false whatever the setting says.
VW_BEFORE = bytes.fromhex('960b000401083a040b0701000000' '48124f')
VW_AFTER = bytes.fromhex('960b000401083a05000701000000' '48124f')


def edit_hud(plain):
    return edit_once(plain, HUD_BEFORE, HUD_AFTER, 'SkyHUD\'s HUD'), 'the value test in SetCrosshairTarget never passes'


def edit_morehud(plain):
    return edit_once(plain, VW_BEFORE, VW_AFTER, 'moreHUD\'s widget'), 'showValueToWeight is always false'


# The System page's entries, in SystemPage.onLoad. Each is Push "text", the
# entry's name; Push 1; InitObject; Push 1, register1, "CategoryList";
# GetMember; Push "entryList"; GetMember; Push "push"; CallMethod; Pop: 51
# bytes, the name the only byte that differs. The first push, five bytes,
# becomes a Jump to the action after the block (Jump's offset counts from its
# own end), so the block is never run.
ENTRY = '9602000840' '960200%s' '9605000701000000' '43' '9605000701000000' '9602000401' '96020008024e' \
        '96020008424e' '9602000843' '52' '17'


def jump(n):
    """A Jump over the n bytes that follow it."""
    return bytes.fromhex('990200') + struct.pack('<h', n)


QUICKSAVE, SAVE, LOAD, MOD_CONFIG, HELP = '0841', '0844', '0845', '0847', '0849'
# Quick Save, Save and Load are three blocks in a row; the fourth push after
# them is Settings ("$SETTINGS", constant 0x46).
SAVES_BEFORE = bytes.fromhex(ENTRY % QUICKSAVE + ENTRY % SAVE + ENTRY % LOAD + '9602000840' '9602000846')
SAVES_AFTER = jump(3 * 51 - 5) + SAVES_BEFORE[5:]
# Help, then Quit ("$QUIT", constant 0x4a).
HELP_BEFORE = bytes.fromhex(ENTRY % HELP + '9602000840' '960200084a')
HELP_AFTER = jump(51 - 5) + HELP_BEFORE[5:]
# Mod Configuration ("$MOD CONFIGURATION", constant 0x47), then Controls
# ("$CONTROLS", constant 0x48). Patrick, 16 Dec 2026: nobody, staff included,
# opens or changes a mod's settings; the server sets them.
MODCFG_BEFORE = bytes.fromhex(ENTRY % MOD_CONFIG + '9602000840' '9602000848')
MODCFG_AFTER = jump(51 - 5) + MODCFG_BEFORE[5:]

# SetShowMod(bshow): Push register1, "_ShowModMenu", register2 (bshow);
# SetMember. register2 becomes false, so _ShowModMenu is false whatever the
# game asks and the If after it never puts "$MOD MANAGER" (Creations) in.
MOD_BEFORE = bytes.fromhex('9602000401' '960200082f' '9602000402' '4f')
MOD_AFTER = bytes.fromhex('9602000401' '960200082f' '9602000500' '4f')

# startPage: "IsVersionAtLeast1126" (constant 0x90); CallMethod; Not; If past
# the block (113 bytes on) that splices "$INSTALLED CONTENT" (constant 0x91)
# in. The block's first push becomes a Jump to where the If goes.
CONTENT_BEFORE = bytes.fromhex('9602000890' '52' '12' '9d02007100' '9602000840' '9602000891')
CONTENT_AFTER = CONTENT_BEFORE[:12] + jump(113 - 5) + CONTENT_BEFORE[17:]


# UpdateSystemButtons hands the game every entry of the page, by its index,
# in GameDelegate.call("SetSaveDisabled", [...]): Quick Save, Save and Load,
# Installed Content and Creations when they are there, then Settings, Mod
# Configuration, Controls, Help and Quit, then abRefreshMode. The game's
# handler sets "disabled" on each object in that array without asking whether
# it is one, so an entry that is never put in (its index undefined, so
# entryList[undefined] is undefined) is a null object to it, and the game
# crashes reading through it the moment the journal opens (31 Oct 2026, dev,
# EXCEPTION_ACCESS_VIOLATION reading 0 at SkyrimSE.exe+0FAE262, with
# Journal_SystemTab and "disabled" in the crash log). Installed Content and
# Creations are already pushed only when their index is defined; the four
# entries this takes off the page are handed over in a fixed place, so each
# of their slots, Push register3 (entryList), register1, "IDX_..."; GetMember;
# GetMember (18 bytes), hands an object of its own instead: Push 0;
# InitObject (a new, empty object, on no list, so its "disabled" draws
# nothing), then Push 0; Pop, which leaves the stack as it was. Same length,
# and every slot still hands one value, so the game's array keeps its places.
def slot(index):
    """The 18 bytes that push entryList[this[IDX_...]], the constant's index given."""
    return bytes.fromhex('9602000403' '9602000401' '96030009') + struct.pack('<H', index) + bytes.fromhex('4e4e')


OWN_OBJECT = bytes.fromhex('960500070000000043' '960500070000000017')
IDX_QUICKSAVE, IDX_SAVE, IDX_LOAD, IDX_SETTINGS, IDX_MOD_CONFIG, IDX_CONTROLS, IDX_HELP, IDX_QUIT = 0x104, 0x105, 0x106, 0x109, 0x10a, 0x10b, 0x10c, 0x10d
# [Quick Save, Save, Load]: their three slots, then Push 3; InitArray.
GIVE_SAVES_BEFORE = slot(IDX_LOAD) + slot(IDX_SAVE) + slot(IDX_QUICKSAVE) + bytes.fromhex('9605000703000000' '42')
GIVE_SAVES_AFTER = OWN_OBJECT * 3 + GIVE_SAVES_BEFORE[54:]
# The push of the rest: Quit's slot, then Help's, which is the one that goes.
GIVE_HELP_BEFORE = slot(IDX_QUIT) + slot(IDX_HELP)
GIVE_HELP_AFTER = GIVE_HELP_BEFORE[:18] + OWN_OBJECT
# Then Controls' slot, Mod Configuration's, which goes, and Settings'.
GIVE_MODCFG_BEFORE = slot(IDX_CONTROLS) + slot(IDX_MOD_CONFIG) + slot(IDX_SETTINGS)
GIVE_MODCFG_AFTER = GIVE_MODCFG_BEFORE[:18] + OWN_OBJECT + GIVE_MODCFG_BEFORE[36:]


def edit_journal(plain):
    edits = []
    for before, after, what in ((SAVES_BEFORE, SAVES_AFTER, 'Quick Save, Save and Load'),
                                (HELP_BEFORE, HELP_AFTER, 'Help'),
                                (MODCFG_BEFORE, MODCFG_AFTER, 'Mod Configuration'),
                                (MOD_BEFORE, MOD_AFTER, 'Creations'),
                                (CONTENT_BEFORE, CONTENT_AFTER, 'Installed Content'),
                                (GIVE_SAVES_BEFORE, GIVE_SAVES_AFTER, 'what SetSaveDisabled gets for Quick Save, Save and Load'),
                                (GIVE_HELP_BEFORE, GIVE_HELP_AFTER, 'what SetSaveDisabled gets for Help'),
                                (GIVE_MODCFG_BEFORE, GIVE_MODCFG_AFTER, 'what SetSaveDisabled gets for Mod Configuration')):
        edits += edit_once(plain, before, after, 'SkyUI\'s journal, ' + what)
    return edits, 'Quick Save, Save, Load, Mod Configuration, Help, Creations and Installed Content never put on the System page'


# ------------------------------------------------------------------ RaceMenu

def _action_records(b, start, end, what):
    """Every action from start to end, the bodies of the functions in it
    included (each follows its DefineFunction in line): (at, op, data, end)."""
    out, at = [], start
    while at < end:
        op = b[at]
        size = struct.unpack_from('<H', b, at + 1)[0] if op >= 0x80 else 0
        data = at + (3 if op >= 0x80 else 1)
        out.append((at, op, data, data + size))
        at = data + size
    if at != end:
        raise SystemExit('STOP. %s: its actions run past the end of their tag.' % what)
    return out


def check_actions(b, start, end, what):
    """Each branch lands on an action, and each function ends on one."""
    recs = _action_records(b, start, end, what)
    starts = {r[0] for r in recs} | {end}
    for at, op, data, stop in recs:
        if op in (0x99, 0x9d) and stop + struct.unpack_from('<h', b, data)[0] not in starts:
            raise SystemExit('STOP. %s: the branch at %d lands inside an action.' % (what, at))
        if op in (0x8e, 0x9b) and stop + struct.unpack_from('<H', b, stop - 2)[0] not in starts:
            raise SystemExit('STOP. %s: the function at %d ends inside an action.' % (what, at))
    return recs


def insert_actions(plain, inserts, what):
    """New actions put into a movie's DoInitAction tags, as edits of the movie.

    inserts is a list of (at, code, branches): code goes in front of the action
    that starts at at, which moves on behind it. branches says, for each branch
    in code, where its two byte offset is in code and where it goes, counted in
    the movie as it was; the at of its own insert there means just after the
    new code. Every branch already in the tag that crosses an insert, the size
    of every function around one, the tag's length and the movie's are given
    their new values, and nothing else changes. An insert may not be where a
    branch already lands or where a function starts or ends, so what each of
    those meant is never a question."""
    points = sorted(a for a, _, _ in inserts)
    total = sum(len(c) for _, c, _ in inserts)

    def before(x):
        return sum(len(c) for a, c, _ in inserts if a < x)

    def upto(x):
        return sum(len(c) for a, c, _ in inserts if a <= x)

    edits, placed = [(4, 4, struct.pack('<I', len(plain) + total).hex())], 0
    for code, s, b0, e in tags(plain, header_end(plain), len(plain), what):
        mine = [a for a in points if b0 < a < e]
        if not mine:
            continue
        if code != 59 or b0 - s != 6:
            raise SystemExit('STOP. %s: an insert is outside a long DoInitAction tag.' % what)
        recs = check_actions(plain, b0 + 2, e, what)
        if any(a not in {r[0] for r in recs} for a in mine):
            raise SystemExit('STOP. %s: an insert is not at the start of an action.' % what)
        for at, op, data, stop in recs:
            if op in (0x99, 0x9d):
                old = struct.unpack_from('<h', plain, data)[0]
                to = stop + old
                if to in points:
                    raise SystemExit('STOP. %s: a branch already lands where an insert goes (%d).' % (what, to))
                new = (to + upto(to)) - (stop + before(stop))
                if not -32768 <= new <= 32767:
                    raise SystemExit('STOP. %s: the branch at %d would no longer reach.' % (what, at))
                if new != old:
                    edits.append((data, 2, struct.pack('<h', new).hex()))
            elif op in (0x8e, 0x9b):
                size = struct.unpack_from('<H', plain, stop - 2)[0]
                if stop in points or stop + size in points:
                    raise SystemExit('STOP. %s: an insert goes where a function starts or ends.' % what)
                new = (stop + size + before(stop + size)) - (stop + before(stop))
                if new > 0xFFFF:
                    raise SystemExit('STOP. %s: the function at %d grows past what its size can say.' % (what, at))
                if new != size:
                    edits.append((stop - 2, 2, struct.pack('<H', new).hex()))
            elif op in (0x8f, 0x94):
                raise SystemExit('STOP. %s: the tag has a Try or With, which this does not move.' % what)
        grown = sum(len(c) for a, c, _ in inserts if a in mine)
        edits.append((s + 2, 4, struct.pack('<I', e - b0 + grown).hex()))
        placed += len(mine)
    if placed != len(inserts):
        raise SystemExit('STOP. %s: an insert is not inside a tag.' % what)
    for a, c, branches in inserts:
        c = bytearray(c)
        here = a + before(a)
        for k, to in branches:
            struct.pack_into('<h', c, k, (to + upto(to)) - (here + k + 2))
        edits.append((a, 0, bytes(c).hex()))
    return edits


def find_once(plain, part, what):
    n = plain.count(part)
    if n != 1:
        raise SystemExit('STOP. %s: the bytes this edit finds are there %d times, not once, so it is not the file '
                         'it was written for.' % (what, n))
    return plain.index(part)


def push_text(s):
    """A Push of the string s, written into the push."""
    return b'\x96' + struct.pack('<H', len(s) + 2) + b'\x00' + s.encode('latin-1') + b'\x00'


def _menu_actions(*instructions):
    """Assemble the small AVM1 routines inserted by the RaceMenu recipe."""
    ops = {
        'member': 0x4e, 'set': 0x4f, 'set-var': 0x1d, 'get-var': 0x1c,
        'local': 0x3c, 'call': 0x52, 'pop': 0x17, 'array': 0x42,
        'not': 0x12, 'equal': 0x49, 'less': 0x48, 'and': 0x60, 'or': 0x61,
        'inc': 0x50, 'return': 0x3e,
    }
    body, labels, jumps = bytearray(), {}, []
    for instruction in instructions:
        if isinstance(instruction, str):
            if instruction.endswith(':'):
                labels[instruction[:-1]] = len(body)
            else:
                body.append(ops[instruction])
            continue
        name, value = instruction
        if name in ('jump', 'if'):
            body += bytes((0x99 if name == 'jump' else 0x9d, 2, 0))
            jumps.append((len(body), value))
            body += b'\0\0'
        elif name == 'function':
            header = b'\0\0\0' + struct.pack('<H', len(value))
            body += b'\x9b' + struct.pack('<H', len(header)) + header + value
        else:
            if name == 'reg':
                data = bytes((4, value))
            elif isinstance(value, int):
                data = b'\x07' + struct.pack('<i', value)
            else:
                data = b'\0' + value.encode('ascii') + b'\0'
            body += b'\x96' + struct.pack('<H', len(data)) + data
    for at, label in jumps:
        struct.pack_into('<h', body, at, labels[label] - (at + 2))
    return bytes(body)


def race_category_update():
    """Reconcile the native category list against the selected shape's rows.

    Run on the item list's existing invalidation callback. It fires after
    native slider replacement, after paint data, and after Papyrus adds
    Height. Look at the raw rows so search never removes a category. Keep
    the catalog separate from the visible array so race or sex changes can
    restore categories, and preserve the current filter when it still fits.
    """
    def push(value):
        return ('push', value)

    def var(name):
        return (push(name), 'get-var')

    def member(name, key):
        return (*var(name), push(key), 'member')

    def method(name, key, *stack_args):
        return (*stack_args, push(len(stack_args)), *var(name), push(key), 'call')

    return _menu_actions(
        push('menu'), *member('this', '_thornswoodRaceMenu'), 'local',
        push('available'), *member('menu', '_thornswoodCategories'), 'local',
        *var('available'), 'not', ('if', 'done'),
        push('categories'), *member('menu', 'categoryList'), 'local',
        push('visible'), *method('categories', '__get__entryList'), 'local',
        push('rows'), *method('this', '__get__entryList'), 'local',
        push('currentFilter'), *member('menu', '_typeFilter'), push('itemFilter'), 'member', 'local',
        push('shown'), *member('categories', 'selectedEntry'), 'local',
        push('flags'), push(2), 'local',  # Keep Race/Sex navigation even while native lists load.
        push('i'), push(0), 'local',
        'rows:',
        *var('i'), *member('rows', 'length'), 'less', 'not', ('if', 'collect-categories'),
        push('row'), *var('rows'), *var('i'), 'member', 'local',
        *member('row', 'enabled'), 'not', ('if', 'advance-row'),
        *member('row', 'sliderMin'), *member('row', 'sliderMax'), 'less', ('if', 'add-flags'),
        # A fixed native paint slot needs an actual texture before it offers anything.
        *member('row', 'filterFlag'), push(16384), 'and', ('if', 'textures'),
        push(0), *member('row', 'extraData'), push('parts'), 'member', 'less', ('if', 'add-flags'),
        *member('row', 'hasColor'), 'not', ('if', 'textures'),
        *method('row', 'hasColor'), ('if', 'add-flags'),
        'textures:',
        *member('row', 'GetTextureList'), 'not', ('if', 'advance-row'),
        push('textures'), *var('menu'), push(1), *var('row'), push('GetTextureList'), 'call', 'local',
        push(0), *member('textures', 'length'), 'less', 'not', ('if', 'advance-row'),
        'add-flags:',
        push('flags'), *var('flags'), *member('row', 'filterFlag'), 'or', 'set-var',
        'advance-row:',
        push('i'), *var('i'), 'inc', 'set-var', ('jump', 'rows'),
        'collect-categories:',
        push('next'), push(0), 'array', 'local',
        push('i'), push(0), 'set-var',
        'categories:',
        *var('i'), *member('available', 'length'), 'less', 'not', ('if', 'compare'),
        push('category'), *var('available'), *var('i'), 'member', 'local',
        *member('category', 'filterFlag'), 'not', ('if', 'advance-category'),
        *member('category', 'flag'), *var('flags'), 'and', 'not', ('if', 'advance-category'),
        *var('category'), push(1), *var('next'), push('push'), 'call', 'pop',
        'advance-category:',
        push('i'), *var('i'), 'inc', 'set-var', ('jump', 'categories'),
        'compare:',
        *member('shown', 'flag'), *var('currentFilter'), 'equal', 'not', ('if', 'rebuild'),
        *member('visible', 'length'), *member('next', 'length'), 'equal', 'not', ('if', 'rebuild'),
        push('i'), push(0), 'set-var',
        'compare-items:',
        *var('i'), *member('next', 'length'), 'less', 'not', ('if', 'done'),
        *var('next'), *var('i'), 'member', *var('visible'), *var('i'), 'member',
        'equal', 'not', ('if', 'rebuild'),
        push('i'), *var('i'), 'inc', 'set-var', ('jump', 'compare-items'),
        'rebuild:',
        *var('categories'), push('_selectedIndex'), push(-1), 'set',
        *var('categories'), push('_curClipIndex'), push(-1), 'set',
        *member('visible', 'length'), push(0), push(2), *var('visible'), push('splice'), 'call', 'pop',
        push('i'), push(0), 'set-var',
        push('selected'), push(0), 'local',
        'copy:',
        *var('i'), *member('next', 'length'), 'less', 'not', ('if', 'refresh'),
        push('category'), *var('next'), *var('i'), 'member', 'set-var',
        *var('category'), push(1), *var('visible'), push('push'), 'call', 'pop',
        *member('category', 'flag'), *var('currentFilter'), 'equal', 'not', ('if', 'advance-copy'),
        push('selected'), *var('i'), 'set-var',
        'advance-copy:',
        push('i'), *var('i'), 'inc', 'set-var', ('jump', 'copy'),
        'refresh:',
        *method('categories', 'InvalidateData'), 'pop',
        *member('visible', 'length'), 'not', ('if', 'done'),
        push(0), *var('selected'), push(2), *var('categories'), push('onItemPress'), 'call', 'pop',
        'done:',
        push(0), 'return',
    )


# onLoad: just after itemList.requestInvalidate(). Every subsequent native
# or Papyrus change reuses this same lifecycle and callback.
CATEGORY_CALLBACK_AT = bytes.fromhex(
    '960d00060000000000000000040108114e960200089b5217'
    '960d00060000000000000000040108114e9610000702000000')
CATEGORY_CALLBACK_AFTER = 24


def _watch_race_categories():
    return _menu_actions(
        ('reg', 1), ('push', 'itemList'), 'member',
        ('push', '_thornswoodRaceMenu'), ('reg', 1), 'set',
        ('reg', 1), ('push', 'itemList'), 'member', ('push', 'onInvalidate'),
        ('function', race_category_update()), 'set',
    )


def _save_race_categories():
    return _menu_actions(
        ('reg', 1), ('push', '_thornswoodCategories'),
        ('push', 0), ('push', 0), ('reg', 1), ('push', 'categoryList'), 'member',
        ('push', '__get__entryList'), 'call', ('push', 'slice'), 'call', 'set',
        # Categories may be delivered after the first item-list refresh.
        ('push', 0), ('reg', 1), ('push', 'itemList'), 'member',
        ('push', 'requestInvalidate'), 'call', 'pop',
    )


# racesex_menu.swf of RaceMenu SE 0.4.20 (Nexus 19080, RaceMenu.bsa), as the
# collection installs it. Each edit below names what it finds; the constants
# (cN) are indexes into the pool of the tag the bytes are in.
#
# THE FOUR TABS. ModeSwitcher.onLoad makes Sliders, Presets and Camera in
# one run: for each, Push '$Sliders' (c34), 1, this, 'addMode' (c21);
# CallMethod; StoreRegister; Pop. Then the three addButton calls,
# setSelectedButton and three rollOver listeners, up to the 'change'
# listener on the group, 208 bytes from the first push. The first push
# becomes a Jump to that listener. InitExtensions makes Sculpt when skee64.ini
# says bEnableSculpting: Push "bEnableSculpting" (c19); GetMember; Not; If
# past the block (62 bytes on); Push '$Sculpt' (c20), 1, this, 'addMode'. The
# push becomes a Jump to where the If goes. With no button in the group,
# ButtonGroup.setSelectedButton returns before it sends "change", so
# onChangeMode never runs and the menu stays as it opens, on the sliders.
TABS_BEFORE = bytes.fromhex('960b000822070100000004010815' '52' '87010002' '17'
                            '960b000823070100000004010815' '52' '87010004' '17'
                            '960b000824070100000004010815' '52' '87010003' '17')
TABS_AFTER = jump(208 - 5) + TABS_BEFORE[5:]
SCULPT_BEFORE = bytes.fromhex('9602000813' '4e' '12' '9d02003e00' '960b000814070100000004010815')
SCULPT_AFTER = SCULPT_BEFORE[:12] + jump(62 - 5) + SCULPT_BEFORE[17:]

# ALL. RaceMenu.onLoad pushes {type: ENTRY_TYPE_CAT (c146, c147),
# bDontHide: true, filterFlag: 1, text: '$ALL' (c150), flag: 2044,
# savedItemIndex: -1, priority: CATEGORY_PRIORITY_START, enabled: true} onto
# the category list, then InvalidateData and onItemPress(0, 0) press it; the
# itemList's requestInvalidate is 167 bytes from the first push. That push
# becomes a Jump to it, so ALL is never made or pressed.
ALL_BEFORE = bytes.fromhex('9604000892080c' '1c' '9602000893' '4e'
                           '9621000894050108950701000000088d0896089707fc070000089807ffffffff0891080c')
ALL_AFTER = jump(167 - 5) + ALL_BEFORE[5:]

# SetCategoriesList, which the game calls with its categories when the menu
# opens. It empties the list but its first entry, ALL:
# entryList.splice(1, entryList.length - 1). With no ALL it has to empty the
# whole list, splice(0, entryList.length - 0): the two pushed 1s become 0s.
SPLICE_BEFORE = bytes.fromhex('96020008f0' '4e' '9605000701000000' '0b'
                              '9617000701000000070200000006000000000000000004010813')
SPLICE_AFTER = bytes.fromhex('96020008f0' '4e' '9605000700000000' '0b'
                             '9617000700000000070200000006000000000000000004010813')

# Keep the game's categories and COLORS, and name the stock warpaint filter
# PAINTS. Jump over the separate NiOverride overlay slots to the existing
# CategoriesInitialized event. They are not Skyrim tint masks.
PAINT_LABEL_BEFORE = bytes.fromhex('9614000894050008950701000000088d091d010897080c')
PAINT_LABEL = bytes.fromhex('960d000894050008950701000000088d') + push_text('PAINTS') + bytes.fromhex('9604000897080c')
OVERLAY_START = bytes.fromhex('960400040308ef4e96020008044e960300091f014e9603000920014e12')
OVERLAY_LENGTH = 790
STACK_NOOP = b'\x4c\x17'  # duplicate the existing top and pop the duplicate

# SetSliders first gave each color slider the game's category plus COLOR, so it
# was listed twice. Each is listed once (#8018), where people look for it
# (#9531): skin tone under BODY beside Sex and Weight, hair color under HAIR
# beside the hair, war paint under PAINTS, and the face's other tints under
# COLORS. COLOR_FILTER gives every one COLOR alone; place_color_slider moves
# the three, after RaceMenu has refined the tint type from the slider itself.
# With skin tone and hair color under COLORS too, the ninth tab of ten, a
# tester reported both as missing.
COLOR_FILTER_BEFORE = bytes.fromhex(
    '960300093e011c9605000895093e011c96020008954e960200080c1c960300091c014e474f')
COLOR_FILTER = bytes.fromhex(
    '960300093e011c960700089507002000004f')  # entryObject.filterFlag = CATEGORY_COLOR
SLIDER_READY = bytes.fromhex('960300093e011c960300095e019b0e00000100726163654d656e75000500960100023e4f')
CATEGORY_BODY, CATEGORY_HAIR, CATEGORY_COLOR, CATEGORY_WARPAINT = 4, 256, 8192, 16384
# RaceMenuDefines.TINT_TYPE_SKINTONE, TINT_TYPE_HAIR and TINT_TYPE_WARPAINT.
COLOR_PLACES = ((6, CATEGORY_BODY), (128, CATEGORY_HAIR), (7, CATEGORY_WARPAINT))


def place_color_slider():
    """if (entryObject.filterFlag == COLOR), the category its tint type has in
    COLOR_PLACES; any other tint stays under COLOR."""
    def field(name):
        return (('push', 'entryObject'), 'get-var', ('push', name), 'member')

    code = [*field('filterFlag'), ('push', CATEGORY_COLOR), 'equal', 'not', ('if', 'done')]
    for tint, category in COLOR_PLACES:
        code += [*field('tintType'), ('push', tint), 'equal', 'not', ('if', 'after-%d' % tint),
                 ('push', 'entryObject'), 'get-var', ('push', 'filterFlag'), ('push', category), 'set',
                 'after-%d:' % tint]
    return _menu_actions(*code, 'done:')


# onChangeColor sends a color picked for one of the game's own sliders by the
# slider, and one picked for a paint by its tint index. It told them apart by
# the COLOR category. The category now only says where a row is listed, so ask
# what the row is: r3.type (c146) == ENTRY_TYPE_SLIDER.
ENTRY_TYPE_SLIDER = 2
COLOR_CALLBACK_BEFORE = bytes.fromhex('960400040308954e960200080c1c960300091c014e60')
COLOR_CALLBACK = (
    bytes.fromhex('960400040308924e960500') + b'\x07' + struct.pack('<i', ENTRY_TYPE_SLIDER)
    + bytes.fromhex('960100031749'))                  # push undefined, pop, Equals2

# The first category is pressed once the list is made, which ALL's press did
# before. Put in just before the list's last requestInvalidate, after the
# send of CategoriesInitialized: if (categoryList._selectedIndex == -1)
# {categoryList.InvalidateData(); categoryList.onItemPress(0, 0);}, the same
# calls onLoad made for ALL. Index 0 is the first category the game sends,
# RACE. Only when nothing is chosen yet, so a later call leaves the person's
# category alone.
CATEGORIES_END = bytes.fromhex('9604000403080e' '4e' '960300092f01' '47' '960700070100000008ef' '1c' '960300091101'
                               '52' '17')

def _press_first():
    head = bytes.fromhex('96040004010813' '4e') + push_text('_selectedIndex') + bytes.fromhex(
        '4e' '960500' '07ffffffff' '49' '12')
    body = bytes.fromhex('960d0006000000000000000004010813' '4e' '960200089a' '52' '17'
                         '961b00060000000000000000060000000000000000070200000004010813' '4e' '960200085f' '52' '17')
    return head + bytes.fromhex('9d0200') + b'\0\0' + body, len(head) + 3


# THE SLIDERS THAT ONLY CHANGE THE PERSON'S OWN SCREEN. Papyrus plugins add
# sliders through RSM_AddSliders, one "name;;section;;callback;;min;;max;;
# interval;;position;;category;;priority" string each, and their categories
# through RSM_AddCategories. In the collection those are RaceMenu's own
# plugin (BODY SCALES: Height, Head, breasts, glutes, biceps and seven weapon
# scales) and XPMSE's three: about fifty more bone scales into BODY SCALES,
# CATEGORY BEAST's tail and CATEGORY CAMERA. Every one of them is a scale or
# a move on a bone of the person's own character in the person's own game
# (NiOverride): the server keeps none of it, so nobody else ever sees it and
# it is gone the next time they play. Height is the one kept, by Patrick's
# rule of 28 Sep ("height and weight stay"), and it goes into BODY beside
# Weight.
#
# RSM_AddSliders: after "if (r3[0] == '') skip", which jumps to the loop's
# step, goes: if (r3[2] != 'ChangeHeight') skip (the same step); r3[1] = 4,
# CATEGORY_BODY, its section; r3.length = 8, so it has no priority, like the
# game's own sliders, and sorts after Weight by the order it came in.
ADD_SLIDERS_AT = bytes.fromhex('960b0004030600000000000000004e' '960200081b' '49' '12' '12' '9d02006a01'
                               '9604000401081c' '4e')
KEEP_HEIGHT_HEAD = bytes.fromhex('96070004030702000000' '4e') + push_text('ChangeHeight') + bytes.fromhex('49' '12')
KEEP_HEIGHT_TAIL = bytes.fromhex('960c00040307010000000704000000' '4f' '96090004030818' '0708000000' '4f')
# RSM_AddCategories: the loop's first push becomes a Jump to where its If
# leaves the loop, so no Papyrus category is put on the list.
ADD_CATEGORIES_BEFORE = bytes.fromhex('9d02007301' '960b0008190701000000040204064e')
ADD_CATEGORIES_AFTER = ADD_CATEGORIES_BEFORE[:5] + jump(0x173 - 5) + ADD_CATEGORIES_BEFORE[10:]


def edit_racemenu(plain):
    what = 'RaceMenu\'s menu'
    edits = []
    for before, after, part in ((TABS_BEFORE, TABS_AFTER, 'the Sliders, Presets and Camera tabs'),
                                (SCULPT_BEFORE, SCULPT_AFTER, 'the Sculpt tab'),
                                (ALL_BEFORE, ALL_AFTER, 'ALL'),
                                (SPLICE_BEFORE, SPLICE_AFTER, 'emptying the category list'),
                                (OVERLAY_START, jump(OVERLAY_LENGTH - 5) + STACK_NOOP + OVERLAY_START[7:], 'the local-only overlay menus'),
                                (ADD_CATEGORIES_BEFORE, ADD_CATEGORIES_AFTER, 'the plugins\' categories')):
        edits += edit_once(plain, before, after, what + ', ' + part)
    end = find_once(plain, CATEGORIES_END + bytes.fromhex('960d0006000000000000000004010813' '4e' '960200089b'),
                    what + ', the end of SetCategoriesList') + len(CATEGORIES_END)
    press, k = _press_first()
    remember = _save_race_categories()
    watch_at = find_once(plain, CATEGORY_CALLBACK_AT, what + ', initial category refresh') + CATEGORY_CALLBACK_AFTER
    at = find_once(plain, ADD_SLIDERS_AT, what + ', RSM_AddSliders') + 28
    step = at + struct.unpack_from('<h', plain, at - 2)[0]
    keep = KEEP_HEIGHT_HEAD + bytes.fromhex('9d0200') + b'\0\0' + KEEP_HEIGHT_TAIL
    label = find_once(plain, PAINT_LABEL_BEFORE, what + ', Paints label') + len(PAINT_LABEL_BEFORE)
    slider = find_once(plain, SLIDER_READY, what + ', completed slider') + len(SLIDER_READY)
    # Keep existing action boundaries and branch offsets: the fixed-size
    # changes jump past the replaced actions to the newly inserted ones.
    skipped = len(PAINT_LABEL_BEFORE) - 5
    edits += edit_once(plain, PAINT_LABEL_BEFORE, jump(skipped) + STACK_NOOP * (skipped // 2),
                       what + ', the Paints label')
    left = len(COLOR_FILTER_BEFORE) - len(COLOR_FILTER)
    # Jump past the old GetMember and add, after assigning the new flag.
    assert left >= 5 and (left - 5) % 2 == 0
    edits += edit_once(plain, COLOR_FILTER_BEFORE, COLOR_FILTER + jump(left - 5) + STACK_NOOP * ((left - 5) // 2),
                       what + ', the original overlapping filters')
    edits += edit_once(plain, COLOR_CALLBACK_BEFORE, COLOR_CALLBACK, what + ', what a picked color is sent for')
    edits += insert_actions(plain, [(end, remember + press, [(len(remember) + k, end)]),
                                    (watch_at, _watch_race_categories(), []),
                                    (at, keep, [(len(KEEP_HEIGHT_HEAD) + 3, step)]),
                                    (label, PAINT_LABEL, []),
                                    (slider, place_color_slider(), [])], what)
    edits.sort()
    for (a, n, _), (b, _, _) in zip(edits, edits[1:]):
        if a + n > b:
            raise SystemExit('STOP. %s: two edits overlap at %d.' % (what, b))
    edited = apply(plain, edits)
    for code, s, b0, e in tags(edited, header_end(edited), len(edited), 'the edited ' + what):
        if code == 59:
            check_actions(edited, b0 + 2, e, 'the edited ' + what)
    return edits, 'RACE first, Height in BODY, and categories for the available controls'


# ---------------------------------------------------------------- the config

VALUE_COLUMNS = ('valueColumn', 'valueWeightColumn', 'alchValueColumn', 'alchValueWeightColumn')


def _avm1_actions(body):
    """Flat action records in the supported handler, including branch targets."""
    records, at = [], 0
    while at < len(body):
        op = body[at]
        if op >= 0x80 and at + 3 > len(body):
            raise SystemExit('STOP. Inventory input has a truncated action header.')
        size = struct.unpack_from('<H', body, at + 1)[0] if op >= 0x80 else 0
        data = at + (3 if op >= 0x80 else 1)
        end = data + size
        if end > len(body) or op in (0x8e, 0x9b, 0x94):
            raise SystemExit('STOP. Inventory input has an unsupported action extent.')
        if op in (0x99, 0x9d) and size != 2:
            raise SystemExit('STOP. Inventory input has an invalid branch.')
        records.append((at, op, data, end))
        at = end
    boundaries = {r[0] for r in records} | {len(body)}
    for at, op, data, end in records:
        if op in (0x99, 0x9d) and end + struct.unpack_from('<h', body, data)[0] not in boundaries:
            raise SystemExit('STOP. Inventory branch is not at an action boundary.')
    return records


def insert_inventory_actions(body, offset, extra):
    """Insert a predicate and rebase every existing Jump/If crossing it."""
    records = _avm1_actions(body)
    _avm1_actions(extra)
    boundaries = {r[0] for r in records} | {len(body)}
    if offset not in boundaries:
        raise SystemExit('STOP. Inventory edit is not at an action boundary.')
    edits = [(offset, 0, extra.hex())]
    for at, op, data, end in records:
        if op not in (0x99, 0x9d):
            continue
        old = struct.unpack_from('<h', body, data)[0]
        target = end + old
        # A branch to the old predicate must also evaluate its added OR arm.
        target += len(extra) if target > offset else 0
        end += len(extra) if at >= offset else 0
        distance = target - end
        if not -32768 <= distance <= 32767:
            raise SystemExit('STOP. Inventory branch exceeds its signed width.')
        if distance != old:
            edits.append((data, 2, struct.pack('<h', distance).hex()))
    edits.sort()
    _avm1_actions(apply(body, edits))
    return edits


def inventory_close_predicate():
    """Use the named control or its current keyboard mapping in this movie."""
    def push(value):
        return b'\x96' + struct.pack('<H', len(value)) + value
    def string(value):
        return push(b'\0' + value.encode('utf8') + b'\0')
    def member(register, *names):
        value = push(bytes((4, register)))
        for name in names:
            value += string(name) + b'\x4e'  # GetMember
        return value
    def integer(value):
        return push(b'\x07' + struct.pack('<i', value))
    def global_skse():
        return string('skse') + b'\x1c'  # GetVariable
    def all_checks(checks):
        value, branches = bytearray(checks[0]), []
        for check in checks[1:]:
            value += b'\x4c\x12\x9d\x02\x00\x00\x00'
            branches.append(len(value) - 2)
            value += check + b'\x10'
        for data in branches:
            struct.pack_into('<h', value, data, len(value) - (data + 2))
        return bytes(value)
    # The menu-context control name can differ from the gameplay binding.
    # InputDelegate carries SKSE's physical code independently. Read the actual
    # gameplay keyboard mapping for this press, never a hardcoded I or cache.
    call = integer(0) + integer(0) + string('Quick Inventory') + integer(3) + \
        global_skse() + string('GetMappedKey') + b'\x52'  # CallMethod
    physical, failures = bytearray(call), []
    for check in (b'\x4c\x44' + string('number') + b'\x66',  # Duplicate, TypeOf, StrictEquals
                  b'\x4c' + integer(0) + b'\x67',           # Greater: mapping > 0
                  b'\x4c' + integer(256) + b'\x48'):       # Less2: keyboard, not mouse/pad
        physical += check + b'\x12\x9d\x02\x00\x00\x00'
        failures.append(len(physical) - 2)
    physical += member(2, 'skseKeycode') + b'\x66'  # Numeric strict equality
    physical += b'\x99\x02\x00\x00\x00'
    done = len(physical) - 2
    failed = len(physical)
    physical += b'\x17' + push(b'\x05\x00')  # Drop invalid mapping, return false
    for data in failures:
        struct.pack_into('<h', physical, data, failed - (data + 2))
    struct.pack_into('<h', physical, done, len(physical) - (done + 2))
    fallback = all_checks([
        global_skse() + b'\x44' + string('object') + b'\x66',
        global_skse() + string('GetMappedKey') + b'\x4e\x44' + string('function') + b'\x66',
        bytes(physical)])
    named = member(2, 'control') + string('Quick Inventory') + b'\x49'
    # A real named control retains its existing behavior, with no new lookup.
    either = named + b'\x4c\x9d\x02\x00' + struct.pack('<h', len(fallback) + 1) + fallback + b'\x11'
    checks = [either]
    # Shared.GlobalFunc.IsKeyPressed also accepts keyHold. The new shortcut
    # must not close from a repeat of the key that just opened the menu.
    checks.append(member(2, 'value') + string('keyDown') + b'\x49')
    for name in ('itemList', 'categoryList'):
        checks.append(member(1, 'inventoryLists', name, 'disableInput') + b'\x12')
    value = all_checks(checks) + b'\x11'  # Or with the existing Tab result
    # Native Tab/Shift-Tab must not read any new input or movie properties.
    return b'\x4c\x9d\x02\x00' + struct.pack('<h', len(value)) + value


def edit_inventory(plain):
    # SkyUI Community 6.11 SE, Nexus file749043. The launcher also checks the
    # compressed source hash; this builder refuses a different original movie.
    if hashlib.sha256(plain).hexdigest() != '2f1b1a41b675d726dfd7a3f3eb8de9335b0ae5bf8c78757198ca1e2cabd309ab':
        raise SystemExit('STOP. Inventory menu is not the supported SkyUI 6.11 SE original.')
    start, size, predicate = 168586, 393, 203
    body = plain[start:start + size]
    if body[predicate:predicate + 2] != b'\x12\x9d':
        raise SystemExit('STOP. Inventory close predicate is missing.')
    extra = inventory_close_predicate()
    edits = [(start + at, remove, insert) for at, remove, insert in insert_inventory_actions(body, predicate, extra)]
    container = [t for t in tags(plain, header_end(plain), len(plain), 'inventory menu') if t[1] == 165451]
    if len(container) != 1 or container[0][0] != 59 or container[0][2] - container[0][1] != 6:
        raise SystemExit('STOP. Inventory input tag is not the supported long DoInitAction.')
    tag_size = container[0][3] - container[0][2]
    edits += [(4, 4, struct.pack('<I', len(plain) + len(extra)).hex()),
              (165453, 4, struct.pack('<I', tag_size + len(extra)).hex()),
              (start - 2, 2, struct.pack('<H', size + len(extra)).hex())]
    return sorted(edits), 'mapped inventory key uses its normal fade and close, after child input and without held repeats'


def edit_config(text):
    """Each views line that names a value column, without it."""
    edits, at = [], 0
    for line in text.split(b'\n'):
        s = line.decode('latin-1')
        if s.startswith('views.') and '.columns' in s.split('=')[0] and '<' in s:
            head, rest = s.split('<', 1)
            inner, tail = rest.split('>', 1)
            cols = [c.strip() for c in inner.split(',')]
            keep = [c for c in cols if c not in VALUE_COLUMNS]
            if keep != cols:
                new = (head + '<' + ', '.join(keep) + '>' + tail).encode('latin-1')
                p = 0
                while line[p] == new[p]:
                    p += 1
                q = 0
                while line[-1 - q] == new[-1 - q] and len(new) - q > p:
                    q += 1
                edits.append((at + p, len(line) - p - q, new[p:len(new) - q].hex()))
        at += len(line) + 1
    if len(edits) < 10:
        raise SystemExit('STOP. SkyUI\'s config had %d views with a value column; the one this edit was written for '
                         'has twelve.' % len(edits))
    return edits, 'the value columns taken out of %d views' % len(edits)


# ---------------------------------------------------------- the face sliders

# The lines of human.ini that do nothing or say again what another says, by
# section, and what stands in their place.
SLIDERS_OUT = {
    'Male': {
        'CME_EyesType=32,Preset,ece_HumEyesType,25': None,
        'CME_LipType=128,Preset,ece_HumLipType,28': None,
        'CME_NoseType=16,Preset,ece_HumNoseType,30': None,
        'ECE_EarShape=8,Preset,ece_HumEarType,7': None,
        'CME_ForeheadFix=8,Slider,None,CME_ForeheadFix': None,
        'CME_JawBackForward=16,Slider,RM_JawBack,RM_JawForward': 'CME_JawBackForward=16,Slider,None,RM_JawForward',
    },
    'Female': {
        'RANs_Age=8,Slider,RANs_AgeYoung,RANs_AgeAdult': None,
    },
}


def edit_sliders(text):
    """RaceMenu's own list of extra face sliders, without SLIDERS_OUT."""
    edits, at, section = [], 0, ''
    left = {s: dict(lines) for s, lines in SLIDERS_OUT.items()}
    for line in text.split(b'\n'):
        s = re.sub(r'\s*([=,])\s*', r'\1', line.decode('latin-1').strip())
        if s.startswith('['):
            section = s.strip('[]')
        elif s in left.get(section, {}):
            put = left[section].pop(s)
            if put is None:
                edits.append((at, len(line) + 1, ''))
            else:
                end = b'\r' if line.endswith(b'\r') else b''
                edits.append((at, len(line), (put.encode('latin-1') + end).hex()))
        at += len(line) + 1
    missed = [section + ' ' + s for section, lines in left.items() for s in lines]
    if missed:
        raise SystemExit('STOP. RaceMenu\'s human.ini has no line %s.' % '; '.join(missed))
    return edits, 'the sliders with no shape for men, and the second age slider for women, taken out'


# --------------------------------------------------------------------- recipes

# (C# name, mod, archive, path in it, path in the game folder, edit, kind)
MENUS = [
    ('SkyUIConfig', 'SkyUI', 'SkyUI_SE.bsa', 'interface\\skyui\\config.txt', 'Data\\Interface\\skyui\\config.txt', edit_config, 'text'),
    ('SkyUIItemCard', 'SkyUI', 'SkyUI_SE.bsa', 'interface\\skyui\\itemcard.swf', 'Data\\Interface\\skyui\\itemcard.swf', edit_itemcard, 'movie'),
    ('SkyHUDMenu', 'SkyHUD', 'SkyHUD.bsa', 'interface\\hudmenu.swf', 'Data\\Interface\\hudmenu.swf', edit_hud, 'movie'),
    ('MoreHUDInfo', 'moreHUD', 'AHZmoreHUD.bsa', 'interface\\ahzhudinfo.swf', 'Data\\Interface\\AHZHudInfo.swf', edit_morehud, 'movie'),
    ('MoreHUDInfoExported', 'moreHUD', 'AHZmoreHUD.bsa', 'interface\\exported\\ahzhudinfo.swf', 'Data\\Interface\\exported\\AHZHudInfo.swf', edit_morehud, 'movie'),
    ('SkyUIJournal', 'SkyUI', 'SkyUI_SE.bsa', 'interface\\quest_journal.swf', 'Data\\Interface\\quest_journal.swf', edit_journal, 'movie'),
    ('SkyUIInventory', 'SkyUI', 'SkyUI_SE.bsa', 'interface\\inventorymenu.swf', 'Data\\Interface\\inventorymenu.swf', edit_inventory, 'movie'),
    ('RaceMenuMenu', 'RaceMenu', 'RaceMenu.bsa', 'interface\\racesex_menu.swf', 'Data\\Interface\\racesex_menu.swf', edit_racemenu, 'movie'),
    ('RaceMenuSliders', 'RaceMenu', 'RaceMenu.bsa', 'meshes\\actors\\character\\facegenmorphs\\racemenu.esp\\sliders\\human.ini',
     'Data\\meshes\\actors\\character\\FaceGenMorphs\\RaceMenu.esp\\sliders\\human.ini', edit_sliders, 'text'),
]


def apply(a, edits):
    out, at = bytearray(), 0
    for e_at, remove, insert in edits:
        out += a[at:e_at] + bytes.fromhex(insert)
        at = e_at + remove
    return bytes(out + a[at:])


def make(data, menu):
    archive, source = menu[2], menu[3]
    where = os.path.join(data, archive)
    if not os.path.isfile(where):
        raise SystemExit('STOP. %s is not in %s. Give --data the Data folder the collection is in.' % (archive, data))
    return make_from(read_archive(where, source), menu)


def make_from(src, menu):
    """The menu made from the mod's own file, src, and the edits that make it."""
    name, mod, archive, source, path, edit, kind = menu
    plain = unpack(src, source) if kind == 'movie' else src
    edits, said = edit(plain)
    edits.sort()
    edited = apply(plain, edits)
    if kind == 'movie':
        tags(edited, header_end(edited), len(edited), 'the edited ' + path)
        if struct.unpack_from('<I', edited, 4)[0] != len(edited):
            raise SystemExit('STOP. %s: the edited movie\'s header does not say its length.' % path)
    made = pack(edited) if kind == 'movie' else edited
    return {'name': name, 'mod': mod, 'archive': archive, 'source': source, 'path': path, 'src': src,
            'made': made, 'edits': edits, 'said': said}


def cs(s):
    return s.replace('\\', '\\\\')


def block(m):
    """One menu's recipe, as it stands in the launcher's file."""
    i2, i3, i4 = ' ' * 8, ' ' * 12, ' ' * 16
    return [i2 + 'public static readonly MenuRecipe %s = new MenuRecipe' % m['name'],
            i2 + '{',
            i3 + 'Mod = "%s",' % m['mod'],
            i3 + 'Archive = "%s",' % m['archive'],
            i3 + 'Source = "%s",' % cs(m['source']),
            i3 + 'SourceSize = %d,' % len(m['src']),
            i3 + 'SourceSha256 = "%s",' % hashlib.sha256(m['src']).hexdigest(),
            i3 + 'Path = "%s",' % cs(m['path']),
            i3 + 'Size = %d,' % len(m['made']),
            i3 + 'Sha256 = "%s",' % hashlib.sha256(m['made']).hexdigest(),
            i3 + 'Edits = new[]',
            i3 + '{',
            *(i4 + 'new MenuEdit(%d, %d, "%s"),' % e for e in m['edits']),
            i3 + '},',
            i2 + '};']


def recipe(made):
    i2 = ' ' * 8
    L = ['// Written by scripts\\mods\\Build-ModMenus.py from the collection\'s SkyUI, SkyHUD,',
         '// moreHUD and RaceMenu archives. Run it again rather than editing this; an edit',
         '// here fails the launcher\'s byte for byte check (#3113).',
         'namespace Thornswood',
         '{',
         '    public sealed partial class MenuRecipe',
         '    {']
    for m in made:
        L += block(m) + ['']
    L += [i2 + '/// <summary>Every mod menu FromGame makes, in this order.</summary>',
          i2 + 'public static readonly MenuRecipe[] Mods = { %s };' % ', '.join(m['name'] for m in made),
          '    }', '}', '']
    return '\n'.join(L)


def take(said, path):
    """Puts the recipe of one menu that List-MovieActions.py --made printed
    into the launcher's file, in place of the one that is there."""
    rows = [json.loads(line) for line in said.splitlines() if line.startswith('{"wants"')]
    if len(rows) != 1:
        raise SystemExit('STOP. That output holds %d recipes and this takes one. The reader prints one when the '
                         'launcher\'s file does not have it yet.' % len(rows))
    lines = rows[0]['wants']
    with open(path, encoding='utf-8', newline='') as f:
        text = f.read()
    end = '\r\n' if '\r\n' in text else '\n'
    have = text.split(end)
    if have.count(lines[0]) != 1:
        raise SystemExit('STOP. %s has no recipe that starts "%s".' % (path, lines[0].strip()))
    at = have.index(lines[0])
    to = have.index(lines[-1], at) + 1
    pinned = [line for line in lines if 'SourceSha256' in line]
    if not pinned or pinned != [line for line in have[at:to] if 'SourceSha256' in line]:
        raise SystemExit('STOP. That recipe was made from another version of the mod\'s file than the one in %s.' % path)
    with open(path, 'w', encoding='utf-8', newline='') as f:
        f.write(end.join(have[:at] + lines + have[to:]))
    return lines[0].split()[4]


def main(argv=None, menus=None):
    """argv as on the command line; menus the rows of MENUS to make, all of
    them when it is not given. tests\\test-6134-mod-tools-pass.ps1 gives the
    rows whose edits it can meet in a made-up archive (#6134)."""
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=DATA)
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--recipe', default=RECIPE)
    ap.add_argument('--take', default='')
    args = ap.parse_args(argv)
    if args.take:
        with open(args.take, encoding='utf-8-sig') as f:
            print('wrote %s in %s' % (take(f.read(), args.recipe), args.recipe))
        return 0
    made = [make(args.data, m) for m in (MENUS if menus is None else menus)]
    for m in made:
        print('%-42s %s: %s bytes from %s bytes (sha256 %s), %d edits' % (
            m['path'], m['said'], format(len(m['made']), ','), format(len(m['src']), ','),
            hashlib.sha256(m['made']).hexdigest()[:16], len(m['edits'])))
    text = recipe(made)
    if args.check:
        have = open(args.recipe, 'rb').read().decode('utf-8') if os.path.isfile(args.recipe) else None
        same = have is not None and have.replace('\r\n', '\n') == text.replace('\r\n', '\n')
        print('  ok    %s is what this writes' % args.recipe if same else
              '  DIFFERS  %s is not what this writes' % args.recipe)
        return 0 if same else 1
    open(args.recipe, 'wb').write(text.encode('utf-8'))
    print('wrote ' + args.recipe)
    return 0


if __name__ == '__main__':
    sys.exit(main())
