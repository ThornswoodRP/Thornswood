"""
List-AttackAnimations.py

Read only. Says, for every behaviour project in the game's animation data,
which clip each attack event plays and how long it runs and when its blows
land, read from the game's own files. Writes nothing.

WHY (#8986, #9000, #9553). A server NPC swings again as soon as the engine's
weapon speed floor allows (about every 0.8 s for a bite), and each swing's
damage lands when it starts, so on the 13 Dec Main playtest a frostbite
spider's three seen bites were seven. The fix paces each swing by the attack
the game plays for it: the clip the race's behaviour graph plays for the
attack event the server sends, how long it runs and when its hit frame is.
Those live in the behaviour files (.hkx) under meshes\\actors and in
meshes\\animationdatasinglefile.txt, inside Skyrim - Animations.bsa, which
only the box holds (scripts/mods/OnBox.ps1 keeps it there since 21 Dec):

    pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister AttackAnimations'

On 22 Dec its first form dumped the spider's, Falmer's, troll's and draugr's
behaviours whole, and the layouts scripts/dev/attack_timings.py reads were
checked against those dumps. This form reads every project with them, so
the people's attacks (DefaultMale and DefaultFemale, whose attacks sit in
behaviour files that 0_Master.hkx refers to) are read too.

WHAT IT PRINTS
  ARCHIVE <archive> <files>       every archive in --data
  PROJECT <project> <folder> <character file> <root behaviour>
                                  every project with animation data, where
                                  its project file is and which behaviour its
                                  character starts in
  EVENT <project> <file> <event> <clips> via <machine>/<state>[/<nested>] [by <variables>]
                                  each attack event a behaviour file answers:
                                  the state it goes to and the clips that
                                  state plays (several, separated by |, when a
                                  variable chooses among them; the variables
                                  are named)
  CLIP <project> <clip> length <s> hits <s,...> stop <s|-> speed <x> crop <a> <b> triggers <event:s,...>
                                  each clip an EVENT line names: its length
                                  and its HitFrame and attackStop times, in
                                  seconds of play
  HKX ..., OBJ, STR, PTR, HEX     a whole dump, as before, of each behaviour
                                  file in which an attack event found no
                                  clip or more than one, so what is left can
                                  be read
  NONE <what>                     something looked for and not found
"""
import argparse
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import bsa  # noqa: E402
import attack_timings as at  # noqa: E402

DUMPED = {
    'hkbBehaviorGraphStringData', 'hkbStateMachine', 'hkbStateMachineStateInfo',
    'hkbStateMachineTransitionInfoArray', 'hkbClipGenerator', 'hkbClipTriggerArray',
    'hkbBehaviorReferenceGenerator', 'hkbManualSelectorGenerator', 'hkbBlenderGeneratorChild',
    'hkbModifierGenerator', 'hkbStateMachineEventPropertyArray', 'BSiStateTaggingGenerator',
    'BSCyclicBlendTransitionGenerator', 'hkbCharacterStringData', 'hkbProjectStringData',
    'hkbVariableBindingSet',
}


def dump(path, raw):
    try:
        version, objects, body, local, glob = at.packfile(raw)
    except Exception as e:  # said, not hidden
        print('HKX %s %d could not be read: %s' % (path, len(raw), e))
        return
    print('HKX %s %d version %d objects %d' % (path, len(raw), version, len(objects)))
    index = {o[0]: i for i, o in enumerate(objects)}
    starts = [o[0] for o in objects]
    strs, ptrs = {}, {}
    for src, dst in local:
        i = at.Behaviour._owner(starts, src)
        if i >= 0:
            text = at.cstring(body, dst)
            if text is not None:
                strs.setdefault(i, []).append((src - objects[i][0], text))
    for src, _sec, dst in glob:
        i = at.Behaviour._owner(starts, src)
        if i >= 0 and dst in index:
            ptrs.setdefault(i, []).append((src - objects[i][0], index[dst]))
    for i, (start, size, cls) in enumerate(objects):
        print('OBJ %d %s at %d size %d' % (i, cls, start, size))
        for off, text in strs.get(i, []):
            print('STR %d +%d %s' % (i, off, text))
        for off, j in ptrs.get(i, []):
            print('PTR %d +%d -> %d' % (i, off, j))
        if cls in DUMPED:
            for o in range(0, size, 32):
                print('HEX %d +%d %s' % (i, o, body[start + o:start + min(size, o + 32)].hex()))


class Archives:
    """Every file under meshes in the archives of a Data folder, read a
    folder at a time when asked for. An archive later in name order does not
    replace an earlier one's file: the first holds it, and the line says
    which."""

    def __init__(self, data):
        self.data = data
        self.where = {}
        self.folders = {}
        for archive in sorted(n for n in os.listdir(data) if n.lower().endswith('.bsa')):
            try:
                entries = bsa.names(os.path.join(data, archive))
            except Exception as e:  # said, not hidden
                print('ARCHIVE %s could not be read: %s' % (archive, e))
                continue
            print('ARCHIVE %s %d' % (archive, len(entries)))
            for name in entries:
                key = at.norm(name)
                if key.startswith('meshes\\'):
                    self.where.setdefault(key, (archive, name))

    def read(self, key):
        key = at.norm(key)
        if key not in self.where:
            return None
        archive, name = self.where[key]
        folder = at.norm(name).rsplit('\\', 1)[0]
        if (archive, folder) not in self.folders:
            self.folders[(archive, folder)] = {
                at.norm(k): v for k, v in bsa.read(os.path.join(self.data, archive), folder).items()}
        return self.folders[(archive, folder)].get(key)


def root_behaviour(raw):
    """The behaviour file a character file starts in, as its string data
    names it."""
    _v, objects, body, local, _g = at.packfile(raw)
    for start, size, cls in objects:
        if cls != 'hkbCharacterStringData':
            continue
        for src, dst in sorted(local):
            if start <= src < start + size:
                text = at.cstring(body, dst)
                if text and text.lower().endswith('.hkx') and 'behavior' in text.lower():
                    return text
    return None


def main():
    p = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    p.add_argument('--data', required=True, help='the Data folder, with the game archives in it')
    args = p.parse_args()
    store = Archives(args.data)
    raw = store.read(at.SINGLEFILE)
    if raw is None:
        print('NONE %s in any archive in %s' % (at.SINGLEFILE, args.data))
        return 0
    projects = at.single_file(raw.decode('latin-1'))
    by_name = {}
    for key in store.where:
        if key.startswith('meshes\\actors\\') and key.endswith('.hkx'):
            by_name.setdefault(key.rsplit('\\', 1)[1], []).append(key)
    unresolved = {}
    for name, info in projects.items():
        if not info['clips']:
            continue
        base = name[:-4] if name.lower().endswith('.txt') else name
        character = next((f for f in info['files'] if at.norm(f).split('\\')[0].startswith('character')
                          and not at.norm(f).startswith('character assets')), None)
        # The project file is the one beside which its character file is:
        # DefaultMale.hkx is both the project, in actors\character, and the
        # character, in actors\character\characters.
        found = [k for k in by_name.get(base.lower() + '.hkx', [])
                 if character and at.joined(k.rsplit('\\', 1)[0], character) in store.where]
        if len(found) != 1:
            print('NONE %s: %d project files named %s.hkx under meshes\\actors with its character file %s beside them'
                  % (name, len(found), base, character or '(none listed)'))
            continue
        folder = found[0].rsplit('\\', 1)[0]
        project = at.Project(name, folder, store.read)
        craw = store.read(at.joined(folder, character))
        root = root_behaviour(craw) if craw else None
        print('PROJECT %s %s %s %s' % (name, folder, character or '-', root or '-'))
        files = [f for f in info['files'] if at.norm(f).startswith('behaviors\\')]
        named = set()
        for f in files:
            graph = project.behaviour(f)
            if graph is None:
                continue
            for event in graph.events:
                if not event or not at.ATTACK_EVENT.search(event):
                    continue
                for sm, state, nested in graph.transitions(event):
                    played = at.clips_under(project, graph, state, event, nested)
                    clips = sorted({c for c, _why in played})
                    why = sorted({v for _c, vs in played for v in vs})
                    print('EVENT %s %s %s %s via %s/%s%s%s' % (
                        name, graph.name, event, '|'.join(clips) or '-', graph.name_of(sm), graph.name_of(state),
                        '/%d' % nested if nested is not None else '', ' by ' + ','.join(why) if why else ''))
                    named.update(clips)
                    if len(clips) != 1:
                        unresolved.setdefault(graph.name, graph)
        for problem in project.problems:
            print('NONE %s' % problem)
        for clip in sorted(named):
            variants = info['clips'].get(clip)
            if not variants:
                print('NONE %s: no clip %s in the animation data' % (name, clip))
                continue
            for c in variants:
                t = at.timing(c)
                if isinstance(t, str):
                    print('NONE %s: clip %s: %s' % (name, clip, t))
                    continue
                print('CLIP %s %s length %s hits %s stop %s speed %s crop %s %s triggers %s' % (
                    name, clip, t['length'], ','.join(str(h) for h in t['hits']) or '-',
                    t['stop'] if t['stop'] is not None else '-', c['speed'], c['cropStart'], c['cropEnd'],
                    ','.join('%s:%s' % tr for tr in c['triggers']) or '-'))
    for key in sorted(unresolved):
        dump(key, store.read(key))
    return 0


if __name__ == '__main__':
    sys.exit(main())
