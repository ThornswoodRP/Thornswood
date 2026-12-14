"""The new RaceMenu palettes and the existing stock eyes opened by #8008."""
import struct


CONTENT = 'thornswood-content.esp'
HAIR_COLORS = (
    (0xE80054, 'HairCopper', 'Copper', (116, 61, 37)),
    (0xE80055, 'HairPlum', 'Plum', (77, 45, 78)),
    (0xE80056, 'HairSlateBlue', 'Slate Blue', (52, 76, 104)),
)
SCALE_COLORS = (
    (0xE80057, 'ScalesJade', 'Jade', (55, 179, 82)),
    (0xE80058, 'ScalesTurquoise', 'Turquoise', (67, 179, 184)),
    (0xE80059, 'ScalesCoral', 'Coral', (210, 99, 89)),
)
# Reserve distinct indexes for the male and female tint lists. Existing
# Skyrim and collection presets keep their indexes even if they move.
SCALE_PRESET_START = 1400
SCALE_STRENGTH = 0.65

PLAYABLE_RACES = dict(zip(range(0x13740, 0x1374A), (
    'Argonian', 'Breton', 'DarkElf', 'HighElf', 'Imperial',
    'Khajiit', 'Nord', 'Orc', 'Redguard', 'WoodElf',
)))

# Improved Eyes keeps these stock HDPT records and their compatible assets.
# Reopen two ordinary colors per sex in each stock race group.
STOCK_EYES = {
    'Argonian': ((0x9D60F, 'Aqua'), (0x9D75C, 'Silver'), (0xA2EAF, 'Olive'), (0xA2F13, 'Yellow')),
    'Human': ((0xE7AEC, 'Amber'), (0x24244, 'IceBlue'), (0x7291B, 'Amber'), (0x40228, 'IceBlue')),
    'DarkElf': ((0x53927, 'DeepRed'), (0x53929, 'DeepRed2'), (0x5392A, 'DeepRed'), (0x5392B, 'DeepRed2')),
    'HighElf': ((0x4020F, 'Orange'), (0x40190, 'DarkYellow'), (0x5153F, 'Orange'), (0x4021C, 'DarkYellow')),
    'WoodElf': ((0x5391F, 'DeepViolet'), (0x53921, 'LightBrown'), (0x5392D, 'DeepViolet'), (0x53959, 'LightBrown')),
    'Khajiit': ((0xEE86D, 'Blue'), (0xEE871, 'Orange'), (0xEE877, 'Blue'), (0xEE87B, 'Orange')),
    'Orc': ((0x4022A, 'IceBlue'), (0x40226, 'Red'), (0x40220, 'IceBlue'), (0x40221, 'Red')),
}
NON_PLAYABLE = 0x04  # HDPT record header
PLAYABLE_PART = 0x01  # HDPT DATA flags
SEX_AND_EXTRA_PART = 0x0E
SKIN_TONE_MASK = (b'TINP', struct.pack('<H', 6))


def add_palette(pairs, hair_fids, scale_presets):
    """Append to the existing male/female lists with their order and defaults intact."""
    insertions = {}
    for label in (b'AHCM', b'AHCF'):
        last = next((i for i in range(len(pairs) - 1, -1, -1) if pairs[i][0] == label), None)
        if last is None:
            raise ValueError(f'missing {label.decode()} hair color list')
        insertions[last] = [(label, struct.pack('<I', fid)) for fid in hair_fids]

    if scale_presets:
        tags = [tag for tag, _ in pairs]
        masks = [i for i, pair in enumerate(pairs) if pair == SKIN_TONE_MASK]
        if len(masks) != 2:
            raise ValueError('expected two Argonian skin-tone masks')
        indexes = {struct.unpack('<H', data)[0] for tag, data in pairs if tag == b'TIRS'}
        for sex, mask in enumerate(masks):
            start = mask + 2
            end = start
            while tags[end:end + 3] == [b'TINC', b'TINV', b'TIRS']:
                end += 3
            if tags[mask + 1:mask + 2] != [b'TIND'] or end == start:
                raise ValueError('skin-tone mask is missing its default or presets')
            additions = []
            for fid, index, alpha in scale_presets:
                index += sex * len(scale_presets)
                if index in indexes:
                    raise ValueError(f'Argonian skin-tone preset index {index} already exists')
                indexes.add(index)
                additions.extend((
                    (b'TINC', struct.pack('<I', fid)),
                    (b'TINV', struct.pack('<f', alpha)),
                    (b'TIRS', struct.pack('<H', index)),
                ))
            insertions[end - 1] = additions

    return [item for i, pair in enumerate(pairs) for item in (pair, *insertions.get(i, ()))]


def make_eye_playable(pairs):
    """Change eye availability and preserve every other head-part field."""
    return [(tag, bytes([data[0] | PLAYABLE_PART]) if tag == b'DATA' else data) for tag, data in pairs]


def variants(plugins, wins, subrecords):
    """Resolve the exact races, eye parts and assets in the winning load order."""
    def required(tag, gid, name=None):
        entry = wins.get((tag, gid))
        if entry is None or entry.flags & 0x20:
            raise ValueError(f'missing character color record {tag.decode()} {gid}')
        source = plugins[entry.pi]
        fields = dict(subrecords(source.data(entry)))
        if name and fields.get(b'EDID') != name.encode('ascii') + b'\0':
            raise ValueError(f'{gid} is no longer {name}')
        return entry, source, fields

    for fid, editor_id, name, rgb in HAIR_COLORS + SCALE_COLORS:
        _, _, fields = required(b'CLFM', (CONTENT, fid), 'Thornswood' + editor_id)
        if fields.get(b'CNAM') != bytes((*rgb, 0)) or fields.get(b'FNAM') != b'\x01\x00\x00\x00':
            raise ValueError(f'authored color {name} does not match its preset')

    races, eyes = [], []
    for fid, race in PLAYABLE_RACES.items():
        entry, _, _ = required(b'RACE', ('skyrim.esm', fid), race + 'Race')
        races.append((entry, race == 'Argonian'))
    for race, variants in STOCK_EYES.items():
        base_races = ('Breton', 'Imperial', 'Nord', 'Redguard') if race == 'Human' else (race,)
        allowed = {('skyrim.esm', fid) for fid, name in PLAYABLE_RACES.items() if name in base_races}
        for index, (fid, color) in enumerate(variants):
            sex = 'Male' if index < 2 else 'Female'
            entry, source, fields = required(b'HDPT', ('skyrim.esm', fid), sex + 'Eyes' + race + color)
            flags = fields.get(b'DATA', b'')
            if (fields.get(b'PNAM') != b'\x02\x00\x00\x00' or len(flags) != 1 or
                    flags[0] & SEX_AND_EXTRA_PART != (2 if sex == 'Male' else 4) or not fields.get(b'MODL')):
                raise ValueError(f'{sex} {race} {color} is no longer a stand-alone eye part')
            for field, tag, name in ((b'RNAM', b'FLST', 'HeadParts' + race), (b'TNAM', b'TXST', None)):
                ref = fields.get(field)
                if not ref or len(ref) != 4 or ref == b'\0' * 4:
                    raise ValueError(f'{sex} {race} {color} has no {tag.decode()} reference')
                asset, asset_source, asset_fields = required(tag, source.gid(struct.unpack('<I', ref)[0]), name)
                if tag == b'TXST' and not asset_fields.get(b'TX00'):
                    raise ValueError(f'{sex} {race} {color} has no eye texture')
                if tag == b'FLST':
                    valid = {asset_source.gid(struct.unpack('<I', data)[0])
                             for item, data in subrecords(asset_source.data(asset)) if item == b'LNAM'}
                    if not allowed.issubset(valid):
                        raise ValueError(f'{sex} {race} {color} lost an allowed race')
            if entry.flags & NON_PLAYABLE or not flags[0] & PLAYABLE_PART:
                eyes.append(entry)
    return races, eyes
