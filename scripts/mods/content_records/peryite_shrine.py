"""The shrine of Peryite in the Catacombs under Falkreath (#10494).

The Storyteller's cleansing asks a party to find it, read what is pinned to it
and break it. Skyrim has the pillar only as scenery (PeryitePillar01, STAT
89B82, read out of Skyrim.esm), which nobody can press, so this is the same
model as a thing somebody can. The world event stands it while it is on
(game/data/world-events.json, props), and its story says what a press does.
"""

EDID = 'ThornswoodActivatorPeryiteShrine'
BOUNDS = (-69, -39, 0, 70, 48, 389)


def records(c):
    return [c.own_record(b'ACTI', c.own_id(EDID), [
        (b'EDID', c.zstr(EDID)), (b'OBND', c.bounds(BOUNDS)), (b'FULL', c.zstr('Shrine of Peryite')),
        (b'MODL', c.zstr('Clutter\\Statues\\PeyritePillar01.nif')), (b'RNAM', c.zstr('Study'))])]
