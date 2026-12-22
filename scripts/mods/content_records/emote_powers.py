"""An emote as a lesser power (#4577, Patrick, 22 Oct 2026). The favourites
menu holds spells and powers, so an emote that is a power can sit on a
favourites key and be pressed without opening the wheel. The power does
nothing of its own: game/plugins/thornswood-emotes.js hears this person cast
it and plays the emote through the wheel's own path, and the server gives it
to every character (EMOTE_POWERS in game/gamemode/character.ts names it by
its form id). Wave first; which others become powers comes once this one is
seen in the game.

The power: a lesser power (SPIT type 3), fire and forget (1), on the self
(0), no cost and no charge, cost set by hand (flag 1) so the game works out
nothing. Its ETYP is Skyrim's Voice slot (EquipTypeVoice, 0x25BEE), where
every power sits. Its one effect is a script effect with no script, the
tea's DATA (TEA_EFFECT_DATA): fire and forget on the self, no duration, no
magnitude and no area, so casting it changes nothing on anybody."""
import struct

EQUIP_TYPE_VOICE = 0x00025BEE   # Skyrim.esm's EquipTypeVoice (EQUP)
LESSER_POWER, FIRE_AND_FORGET, ON_SELF, MANUAL_COST = 3, 1, 0, 0x00000001
EMOTE_POWERS = (
    ('Wave', 'You wave.'),
)


def records(c):
    out = []
    for name, words in EMOTE_POWERS:
        power_edid = 'ThornswoodEmote%s' % name
        effect_edid = power_edid + 'Effect'
        effect = c.own_id(effect_edid)
        data = bytearray(c.TEA_EFFECT_DATA)
        struct.pack_into('<I', data, 0, c.TEA_EFFECT_FLAGS)
        out.append(c.own_record(b'MGEF', effect, [
            (b'EDID', c.zstr(effect_edid)), (b'FULL', c.zstr(name)),
            (b'DATA', bytes(data)), (b'SNDD', b''), (b'DNAM', c.zstr(words))]))
        out.append(c.own_record(b'SPEL', c.own_id(power_edid), [
            (b'EDID', c.zstr(power_edid)), (b'OBND', c.bounds((0, 0, 0, 0, 0, 0))),
            (b'FULL', c.zstr(name)), (b'ETYP', struct.pack('<I', EQUIP_TYPE_VOICE)),
            (b'DESC', c.zstr(words)),
            (b'SPIT', struct.pack('<IIIfIIffI', 0, MANUAL_COST, LESSER_POWER, 0.0,
                                  FIRE_AND_FORGET, ON_SELF, 0.0, 0.0, 0)),
            (b'EFID', struct.pack('<I', effect)), (b'EFIT', struct.pack('<fII', 0.0, 0, 0))]))
    return out
