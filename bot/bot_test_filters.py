"""Structured requirements shared by playtest posts and their search."""
import re

TEST_AREAS = ('Launcher', 'Installer', 'Discord', 'Website', 'In-Game')
FIELDS = ('area', 'race', 'profession', 'half', 'class', 'hold')
LABELS = ('Area', 'Race', 'Profession', 'Profession half', 'Class', 'Hold')
HEAD = 'Test filters: '
VALUE = re.compile(r"[\w][\w .’'\-]*\Z")


def filter_values(values):
    """Validate the six values and return their display spelling."""
    if len(values) != len(FIELDS):
        raise ValueError('Enter area, race, profession, profession half, class, and hold.')
    area = next((a for a in TEST_AREAS if a.casefold() == values[0].strip().casefold()), None)
    if area is None:
        raise ValueError('Area must be Launcher, Installer, Discord, Website, or In-Game.')
    result = [area]
    for label, raw in zip(LABELS[1:], values[1:]):
        parts = [part.strip() for part in raw.split(',')]
        if len(raw) > 90 or not all(VALUE.fullmatch(part) for part in parts):
            raise ValueError('Enter %s or Any. Separate alternatives with commas.' % label.lower())
        if any(part.casefold() == 'any' for part in parts):
            if len(parts) != 1:
                raise ValueError('%s must be Any or specific values.' % label)
            parts = ['Any']
        result.append(', '.join(parts))
    return tuple(result)


def bound_filters(body):
    """Read the machine-readable line wherever the existing post renders it."""
    lines = [line[len(HEAD):] for line in body.splitlines() if line.startswith(HEAD)]
    if not lines:
        return None
    if len(lines) != 1:
        raise ValueError('Write exactly one Test filters line.')
    pairs = [part.strip().partition('=') for part in lines[0].split('|')]
    if len(pairs) != len(FIELDS) or tuple(key.strip().casefold() for key, sep, _ in pairs if sep) != FIELDS:
        raise ValueError('Use area=, race=, profession=, half=, class= and hold= in that order.')
    return filter_values([value.strip() for _, _, value in pairs])


def filter_line(values):
    return HEAD + ' | '.join('%s=%s' % (key, value) for key, value in zip(FIELDS, values))


def message_filters(message):
    """Metadata for long historical starters can also live in an embed."""
    return bound_filters('\n'.join([message.content] + [
        embed.description or '' for embed in message.embeds]))


def matches_filters(values, requested):
    """Specific queries include tasks open to Any. Query Any selects unrestricted tasks."""
    if values is None:
        return not any(requested)
    for value, query in zip(values, requested):
        if not query:
            continue
        options = {item.strip().casefold() for item in value.split(',')}
        if query == 'any':
            if 'any' not in options:
                return False
        elif 'any' not in options and query not in options:
            return False
    return True
