"""The perk that shows a worn ring or necklace in the steal window (#9823).

Light Fingers, the skill tree's Pickpocket perk, is "take a worn ring or
necklace". What the game lists in the steal window is what the person does
not wear, unless the thief holds a perk that answers its entry point 61, Can
Pickpocket Equipped Item. Skyrim has two: Misdirection (PERK 0x58201), for
weapons, and Perfect Touch (0x58205), for everything worn. Neither is Light
Fingers, so this is Misdirection's record, read out of Skyrim.esm on 28 Dec
2026, with another condition on the item: it is jewellery and not a circlet.

A ring or a necklace is told by VendorItemJewelry and not ClothingCirclet.
ClothingNecklace would leave out most amulets of the Divines, which don't
carry it. The Daedric rings carry neither, so they stay on. The Mage's Circlet
is the one circlet without ClothingCirclet, and counts with the rings.

The front plugin gives it to whoever holds Light Fingers and takes it back.
It has no condition on the thief, as nothing else gives it, and it is not one
a perk menu shows. The server holds each take to the same two keywords
(MpActor::MayTakeWorn in the fork).
"""
import struct

PERK_NAME = 'ThornswoodPerkLightFingers'
VENDOR_ITEM_JEWELRY = 0x0008F95A   # VendorItemJewelry (KYWD), Skyrim.esm
CLOTHING_CIRCLET = 0x0010CD08      # ClothingCirclet (KYWD), Skyrim.esm
CAN_PICKPOCKET_WORN = 61           # the entry point, as Misdirection has it
HAS_KEYWORD = 560                  # the condition Misdirection asks of the item


def has_keyword(keyword, answer):
    """A CTDA: the item has the keyword (1) or not (0)."""
    return struct.pack('<B3xfHHIIIIi', 0, answer, HAS_KEYWORD, 0, keyword, 0, 0, 0, -1)


def records(c):
    return [c.own_record(b'PERK', c.own_id(PERK_NAME), [
        (b'EDID', c.zstr(PERK_NAME)),
        (b'FULL', c.zstr('Light Fingers')),
        (b'DESC', c.zstr('Take a worn ring or necklace.')),
        # Not a trait, no level, one rank, not playable, hidden.
        (b'DATA', bytes([0, 0, 1, 0, 1])),
        (b'PRKE', bytes([2, 0, 0])),                            # an entry point
        (b'DATA', bytes([CAN_PICKPOCKET_WORN, 1, 3])),          # set a value; asks of three
        (b'PRKC', bytes([2])),                                  # of the item:
        (b'CTDA', has_keyword(VENDOR_ITEM_JEWELRY, 1.0)),
        (b'CTDA', has_keyword(CLOTHING_CIRCLET, 0.0)),
        (b'EPFT', bytes([1])),
        (b'EPFD', struct.pack('<f', 1.0)),
        (b'PRKF', b''),
    ])]
