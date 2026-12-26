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
checked against those dumps. Its second form read every project: each
creature's events played one clip each, but the people's attackStart named
every clip of their attack machine, since which one plays depends on the
weapon in hand, on the walk forms of each attack and on what the graph is
doing. Its dumps of those behaviours showed how the game picks, and this form
works the first swing out the way the game does (attack_timings.first_swing,
for each weapon a server NPC can hold) and prints it as SWING.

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
  SWING <project> <event> <hands> length <s> hits <s,...> speed <weapon|clip> clips <clips>
                                  each attack event as a server NPC's first
                                  swing plays it, for the hands named (any:
                                  every weapon alike): when it is over and
                                  when its blows land, in seconds at speed 1,
                                  and whether the clips play at the weapon's
                                  speed or their own (attack_timings.swing)
  UNTIMED <project> <event> <hands> <reason>
                                  an event with no such swing for those hands
  SHOT <project> <event> <hand> length <s> hits <s,...> speed <weapon|clip> clips <clips>
                                  a shot's draw (over when the bow is drawn,
                                  the arrow in the hand at its hit) and its
                                  release (the arrow gone at its hit) with a
                                  bow and a crossbow (attack_timings.shot)
  UNSHOT <project> <event> <hand> <reason>
                                  a graph that draws that weapon and has no
                                  such draw or release
  NONE <what>                     something looked for and not found
"""
import argparse
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import attack_timings as at  # noqa: E402

SHOT_EVENTS = set(at.DRAWS.values()) | {at.RELEASE}


def say_archive(archive, got):
    print('ARCHIVE %s %s' % (archive, got))


def main():
    p = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    p.add_argument('--data', required=True, help='the Data folder, with the game archives in it')
    args = p.parse_args()
    store = at.Archives(args.data, say_archive)
    raw = store.read(at.SINGLEFILE)
    if raw is None:
        print('NONE %s in any archive in %s' % (at.SINGLEFILE, args.data))
        return 0
    for name, info, where in at.find_projects(store, at.single_file(raw.decode('latin-1'))):
        if isinstance(where, str):
            print('NONE %s: %s' % (name, where))
            continue
        project = at.Project(name, where['folder'], store.read)
        root = where['root']
        print('PROJECT %s %s %s %s' % (name, where['folder'], where['character'] or '-', root or '-'))
        files = at.behaviour_files(info['files'])
        clips_timed = at.clips_of(project, info)
        named = set()
        for f in files:
            graph = project.behaviour(f)
            if graph is None:
                continue
            for event in graph.events:
                if not event or not (at.ATTACK_EVENT.search(event) or event in SHOT_EVENTS):
                    continue
                for sm, state, nested in graph.transitions(event):
                    played = at.clips_under(project, graph, state, event, nested)
                    clips = sorted({c for c, _why in played})
                    why = sorted({v for _c, vs in played for v in vs})
                    print('EVENT %s %s %s %s via %s/%s%s%s' % (
                        name, graph.name, event, '|'.join(clips) or '-', graph.name_of(sm), graph.name_of(state),
                        '/%d' % nested if nested is not None else '', ' by ' + ','.join(why) if why else ''))
                    named.update(clips)
        events = at.attack_events(project, files)
        top = project.behaviour(root) if root else None
        for key in sorted(events) if top is not None else []:
            event = events[key]
            groups = {}
            for hand, got in at.swings(project, top, event, clips_timed).items():
                groups.setdefault(repr(got), (got, []))[1].append(at.HANDS[hand])
            for got, hands in groups.values():
                named_hands = 'any' if len(hands) == len(at.HANDS) else ','.join(hands)
                if isinstance(got, str):
                    print('UNTIMED %s %s %s %s' % (name, event, named_hands, got))
                else:
                    print('SWING %s %s %s length %s hits %s speed %s clips %s' % (
                        name, event, named_hands, got['length'], ','.join(str(h) for h in got['hits']),
                        got['speed'], '|'.join(got['clips'])))
        for event, by_hand in (at.shots(project, top, clips_timed) if top is not None else {}).items():
            for hand, got in by_hand.items():
                if isinstance(got, str):
                    if not got.endswith(' among nothing'):
                        print('UNSHOT %s %s %s %s' % (name, event, hand, got))
                else:
                    print('SHOT %s %s %s length %s hits %s speed %s clips %s' % (
                        name, event, hand, got['length'], ','.join(str(h) for h in got['hits']) or '-',
                        got['speed'], '|'.join(got['clips'])))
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
    return 0


if __name__ == '__main__':
    sys.exit(main())
