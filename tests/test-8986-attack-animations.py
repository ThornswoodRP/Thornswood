"""
test-8986-attack-animations.py

#8986. A server NPC swings as often as the engine's weapon speed floor
allows, faster than its attack plays, and its blow lands when the swing
starts. Pacing it by the attack takes the game's own behaviour graphs and
animation data, which only the box holds, so the deploy gate's List-GameData
verb runs scripts/dev/List-AttackAnimations.py there. This runs it over a
made-up data folder whose behaviours are written by tests/fixtures/8986/havok.py
in the layouts read off the box's dumps on 22 Dec 2026:

  A1  every archive is named with its file count;
  A2  a project with animation data is found by its project file under
      meshes\\actors, with its character file and the behaviour that
      character starts in; one with no data is left out;
  A3  an attack event fired by a wildcard transition to a nested state plays
      that nested state's clip (the spider's attackStart_Bite1 plays
      Attack_BiteHigh, not the attack machine's start state);
  A4  a transition with no nested state plays the state's start state, a
      disabled transition plays nothing, and an event that only opens a combo
      window (AttackWinStart) is no attack;
  A5  a reference to another behaviour file is followed into that file,
      where the same event is looked for again; a selector a variable drives
      names every clip it can play and the variable;
  A6  each clip named has its length and hit and stop times in seconds of
      play: the animation's length less its crops, over its speed;
  A7  each attack event's first swing, for each weapon a server NPC can
      hold: a creature's alike for every hand, the people's picked by
      iRightHandType, both forms of a swing, at the weapon's speed, and not
      an arm layer nor the combo's follow-up; no whole dumps;
  A8  a data folder with no animation data says NONE and exits 0;
  A9  attack_timings.swing: hit frames within a frame agree, others do not,
      nor a mix of speeds or a speed bound to anything but the weapon's;
  A10 scripts/dev/Build-AttackTimings.py writes the table the engine reads,
      a project keyed by its file under meshes, a row per hand or one for
      any, and the clips and the untimed hands in game/data;
  A11 and says, for each race, the attacks the engine would swing (a bash
      with a bow) that have no row, and a graph with no project;
  A12 with no animation data it stops and writes nothing.
  A13 it stops, naming the race, when an NPC the server keeps is of a race
      the engine would never swing for (a graph not in the animation data,
      or none of its attacks timed) with the graph for a kept NPC's sex, and
      when the population is missing or names no race or sex;
  A14 a project's behaviour files are every file it lists but its character
      files, whatever their folder is called;
  A15 the attacks the engine swings: left ones unarmed and not with a weapon
      in the right hand, rotating ones always, never a power attack;
  A16 a weapon held in both hands is in the left one too, as the game sets
      its graph, so an archer's bash is the bow's and not the shorter
      one-handed one (#10192);
  A17 a shot is the draw, until its clip says bowDrawn, and the release that
      the draw's own states answer: a bow's not mixed with the crossbow's, no
      Quick Shot, and no melee swing let go on the same event; the builder
      writes them for the hand that draws, and nothing for a graph that draws
      no bow (#10192);
  A18 a clip that does not play at speed 1 has the triggers its generator
      sets, from its start in seconds of the animation and from its end in
      seconds of play, not the file's, which mixes the two (#10192).

Read only, apart from its own temporary folder.
"""

import importlib.util
import json
import os
import struct
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LISTER = os.path.join(ROOT, 'scripts', 'dev', 'List-AttackAnimations.py')
BUILDER = os.path.join(ROOT, 'scripts', 'dev', 'Build-AttackTimings.py')
passed = failed = 0


def yes(what, cond):
    global passed, failed
    if cond:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


def module(name, *path):
    spec = importlib.util.spec_from_file_location(name, os.path.join(ROOT, *path))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


FX = module('fx8986', 'tests', 'fixtures', '2827', 'from-game-fixture.py')
H = module('havok8986', 'tests', 'fixtures', '8986', 'havok.py')


def spider():
    p = H.Pack()
    H.string_data(p, ['attackExit', 'attackStart_Bite1', 'attackStart_Bite2', 'AttackWinStart', 'attackStart_Old'])
    root = H.machine(p, 'Root')
    H.graph(p, root)
    H.state(p, root, 0, 'Idle', 0, H.clip(p, 'Idle'))
    inner = H.machine(p, 'AttackBehavior', start=6)
    H.state(p, root, 1, 'AttackState', 1, inner)
    H.state(p, inner, 0, 'Attack_BiteHigh', 6, H.clip(p, 'Attack_BiteHigh'))
    H.state(p, inner, 1, 'Attack_BiteLow', 7, H.clip(p, 'Attack_BiteLow'))
    wild = H.transitions(p, [(1, 1, 6, 0x1100), (2, 1, 7, 0x1100), (3, 1, None, 0), (4, 0, None, 0x20)])
    p.pointer(root, 160, wild)
    return p.build()


def master():
    p = H.Pack()
    H.string_data(p, ['attackStart'])
    root = H.machine(p, 'MasterBehavior')
    H.graph(p, root)
    ref = p.add('hkbBehaviorReferenceGenerator', 96)
    p.string(ref, 56, 'Weapon')
    p.string(ref, 72, 'Behaviors\\1HM_Behavior.hkx')
    out = H.transitions(p, [(0, 1, None, 0)])
    H.state(p, root, 0, 'Unarmed', 0, H.clip(p, 'Idle'), out)
    H.state(p, root, 1, 'WeaponState', 1, ref)
    return p.build()


def one_handed():
    """The people's attack, as the game's 1HM_Behavior lays it out: the
    attack state plays a selector driven by iRightHandType (fists, then a
    sword's machine), the sword's attack machine has its right swing (a
    standing and a walking form of the same timing, at the weapon's speed,
    over an arm layer with no blow) and, entered from it by attackStart, the
    combo's left swing. Its bash plays a selector driven by iLeftHandType:
    the one-handed bash with nothing there, the bow's with a bow, and none
    here for a crossbow. A bow and a crossbow are drawn and let go in a state
    of their own each, the bow's draw picked by the Quick Shot perk, and a
    sword's charged swing is let go on the same event."""
    p = H.Pack()
    H.string_data(p, ['attackStop', 'attackStart', 'bashStart', 'bowAttackStart', 'attackRelease', 'crossbowAttackStart',
                      'bowDrawn'],
                  ['iRightHandType', 'weaponSpeedMult', 'iIsPlayer', 'iLeftHandType', 'bPerkQuickDraw'])
    root = H.machine(p, '1HM_Behavior')
    H.graph(p, root)
    hand = p.add('hkbManualSelectorGenerator', 96)
    p.string(hand, 56, 'AttackRightMSG')
    p.pointer(hand, 16, H.bindings(p, [('selectedGeneratorIndex', 0)]))
    p.pointer(hand, 64, H.clip(p, 'H2H_Hook'))
    sword = H.machine(p, '1HM_AttackBehavior')
    p.pointer(hand, 72, sword)
    right = p.add('hkbBlenderGenerator', 96)
    p.string(right, 56, 'AttackRight_Blend')
    for k, name in enumerate(['1HM_AttackRight', '1HM_WalkAttackRight']):
        c = H.clip(p, name)
        p.pointer(c, 16, H.bindings(p, [('playbackSpeed', 1)]))
        p.pointer(right, 64 + 8 * k, c)
    p.pointer(right, 80, H.clip(p, 'ArmLayer'))
    combo = H.transitions(p, [(1, 1, None, 0), (4, 1, None, 0)])
    H.state(p, sword, 0, 'AttackRight_State', 0, right, combo)
    H.state(p, sword, 1, 'AttackLeft_State', 1, H.clip(p, '1HM_AttackLeft'))
    bash = p.add('hkbManualSelectorGenerator', 128)
    p.string(bash, 56, 'BashMSG')
    p.pointer(bash, 16, H.bindings(p, [('selectedGeneratorIndex', 3)]))
    for k in range(8):
        p.pointer(bash, 64 + 8 * k, H.clip(p, 'Bow_BlockBash' if k == 7 else '1HM_BlockBash'))
    quick = p.add('hkbManualSelectorGenerator', 96)
    p.string(quick, 56, 'BowDrawMSG')
    p.pointer(quick, 16, H.bindings(p, [('selectedGeneratorIndex', 4)]))
    p.pointer(quick, 64, H.clip(p, 'Bow_DrawNock'))
    p.pointer(quick, 72, H.clip(p, 'Bow_DrawNock_QuickShot'))
    for sid, name, drawing, loosing in ((3, 'Bow', quick, 'Bow_Release'),
                                        (4, 'CrossBow', H.triggers(p, H.clip(p, 'CrossBow_Aim'), [(6, 0.8, False)]),
                                         'CrossBow_Release')):
        aim = H.machine(p, name + '_AttackBehavior')
        H.state(p, aim, 0, name + 'Draw', 0, drawing, H.transitions(p, [(4, 1, None, 0)]))
        loosed = H.clip(p, loosing)
        if name == 'CrossBow':
            H.triggers(p, loosed, [(0, -0.04, True)])
        H.state(p, aim, 1, name + '_Release', 1, loosed)
        H.state(p, root, sid, name + '_AttackState', sid, aim)
    out = H.transitions(p, [(1, 1, None, 0), (2, 2, None, 0), (3, 3, None, 0), (5, 4, None, 0)])
    H.state(p, root, 0, 'Idle1HM', 0, H.clip(p, 'Idle1HM'), out)
    H.state(p, root, 1, 'AttackState', 1, hand)
    H.state(p, root, 2, 'BashState', 2, bash)
    return p.build()


ADS = '\r\n'.join([
    '3', 'FrostbiteSpiderProject.txt', 'DefaultMale.txt', 'BucketProject.txt',
    # FrostbiteSpiderProject.txt: its files, then its clips
    '23', '1', '2', 'Behaviors\\SpiderBehavior.hkx', 'Characters\\SpiderCharacter.hkx', '1',
    'Attack_BiteHigh', '0', '1', '0', '0', '2', 'HitFrame:0.633333', 'ReturnToDefault:1.166667', '',
    'Attack_BiteLow', '1', '2', '0.1', '0.2', '2', 'HitFrame:0.9', 'attackStop:1.3', '',
    # its motion data: each animation's length
    '10', '0', '1.166667', '0', '0', '', '1', '1.5', '0', '0', '',
    # DefaultMale.txt
    '127', '1', '3', 'Behaviors\\0_Master.hkx', 'Behaviors\\1HM_Behavior.hkx', 'Characters\\DefaultMale.hkx', '1',
    '1HM_AttackA', '0', '1', '0', '0', '1', 'HitFrame:0.5', '',
    '1HM_AttackB', '1', '1', '0', '0', '2', 'HitFrame:0.4', 'HitFrame:0.8', '',
    'H2H_Hook', '2', '1', '0', '0', '2', 'HitFrame:0.533333', 'attackStop:1.033333', '',
    '1HM_AttackRight', '3', '1', '0', '0', '2', 'HitFrame:0.366667', 'attackStop:1.286667', '',
    '1HM_WalkAttackRight', '4', '1', '0', '0', '2', 'HitFrame:0.366667', 'attackStop:1.3', '',
    'ArmLayer', '5', '1', '0', '0', '0', '',
    '1HM_AttackLeft', '6', '1', '0', '0', '1', 'HitFrame:0.2', '',
    '1HM_BlockBash', '7', '1', '0', '0', '2', 'HitFrame:0.099', 'bashExit:0.266667', '',
    'Bow_BlockBash', '8', '1', '0', '0', '2', 'HitFrame:0.267', 'bashExit:0.833333', '',
    'Bow_DrawNock', '9', '1', '0', '0', '2', 'arrowAttach:0.3', 'bowDrawn:1.666667', '',
    'Bow_DrawNock_QuickShot', '10', '2', '0', '0', '2', 'arrowAttach:0.3', 'bowDrawn:0.833333', '',
    'Bow_Release', '11', '1', '0', '0', '2', 'arrowRelease:0.033333', 'attackStop:0.76', '',
    # Played at twice the speed: what its behaviour sets is written cut to the
    # clip's length in play, or from its end (A18).
    'CrossBow_Aim', '12', '2', '0', '0', '1', 'bowDrawn:0.5', '',
    'CrossBow_Release', '13', '2', '0', '0', '2', 'arrowRelease:0.133333', 'attackStop:1.376667', '',
    '70', '0', '1.2', '0', '0', '', '1', '1.4', '0', '0', '', '2', '1.133333', '0', '0', '',
    '3', '1.3', '0', '0', '', '4', '1.3', '0', '0', '', '5', '2', '0', '0', '', '6', '1', '0', '0', '',
    '7', '0.266667', '0', '0', '', '8', '0.833333', '0', '0', '',
    '9', '1.666667', '0', '0', '', '10', '1.666667', '0', '0', '', '11', '0.8', '0', '0', '',
    '12', '1', '0', '0', '', '13', '2.833333', '0', '0', '',
    # BucketProject.txt: no data
    '4', '1', '1', 'Behaviors\\Bucket.hkx', '0',
    ''])


def run(data):
    r = subprocess.run([sys.executable, LISTER, '--data', data], capture_output=True, text=True)
    return r.returncode, r.stdout.splitlines(), r.stderr


with tempfile.TemporaryDirectory() as tmp:
    data = os.path.join(tmp, 'Data')
    os.makedirs(data)
    FX.archive(os.path.join(data, 'Skyrim - Animations.bsa'), [
        ('meshes', 'animationdatasinglefile.txt', ADS.encode('latin-1')),
        ('meshes\\actors\\frostbitespider', 'frostbitespiderproject.hkx', b'project'),
        ('meshes\\actors\\frostbitespider\\behaviors', 'spiderbehavior.hkx', spider()),
        ('meshes\\actors\\frostbitespider\\characters', 'spidercharacter.hkx',
         H.character('Behaviors\\SpiderBehavior.hkx')),
        ('meshes\\actors\\character', 'defaultmale.hkx', b'project'),
        ('meshes\\actors\\character\\behaviors', '0_master.hkx', master()),
        ('meshes\\actors\\character\\behaviors', '1hm_behavior.hkx', one_handed()),
        ('meshes\\actors\\character\\characters', 'defaultmale.hkx', H.character('Behaviors\\0_Master.hkx')),
    ])
    FX.archive(os.path.join(data, 'Skyrim - Meshes0.bsa'), [('meshes\\clutter', 'bucket.nif', b'x')])
    code, out, err = run(data)
    yes('the lister ran and exited 0 (%s)' % err.strip()[-300:], code == 0)
    yes('A1 both archives are named with their files', 'ARCHIVE Skyrim - Animations.bsa 8' in out and
        'ARCHIVE Skyrim - Meshes0.bsa 1' in out)
    yes('A2 the spider\'s project, character and root behaviour',
        'PROJECT FrostbiteSpiderProject.txt meshes\\actors\\frostbitespider Characters\\SpiderCharacter.hkx '
        'Behaviors\\SpiderBehavior.hkx' in out)
    yes('A2 a project with no data is left out', not any('BucketProject' in l for l in out))
    spider_file = 'meshes\\actors\\frostbitespider\\behaviors\\spiderbehavior.hkx'
    yes('A3 Bite1 plays the nested state\'s clip', 'EVENT FrostbiteSpiderProject.txt %s attackStart_Bite1 '
        'Attack_BiteHigh via Root/AttackState/6' % spider_file in out)
    yes('A3 Bite2 plays the other nested clip', 'EVENT FrostbiteSpiderProject.txt %s attackStart_Bite2 '
        'Attack_BiteLow via Root/AttackState/7' % spider_file in out)
    yes('A4 a combo window is no attack', not any(' AttackWinStart ' in l for l in out))
    yes('A4 a disabled transition plays nothing', not any(' attackStart_Old ' in l for l in out))
    master_file = 'meshes\\actors\\character\\behaviors\\0_master.hkx'
    hm_file = 'meshes\\actors\\character\\behaviors\\1hm_behavior.hkx'
    yes('A5 the master\'s attackStart follows the reference into 1HM_Behavior and names every clip it can reach',
        'EVENT DefaultMale.txt %s attackStart 1HM_AttackLeft|1HM_AttackRight|1HM_WalkAttackRight|ArmLayer|H2H_Hook '
        'via MasterBehavior/WeaponState by iRightHandType' % master_file in out)
    yes('A5 the 1HM file\'s own attackStart, with the variable that picks',
        'EVENT DefaultMale.txt %s attackStart 1HM_AttackRight|1HM_WalkAttackRight|ArmLayer|H2H_Hook '
        'via 1HM_Behavior/AttackState by iRightHandType' % hm_file in out)
    clips = [l for l in out if l.startswith('CLIP ')]
    yes('A6 a clip at speed 1 with no crop: its length and hit frame',
        any(l.startswith('CLIP FrostbiteSpiderProject.txt Attack_BiteHigh length 1.1667 hits 0.6333 stop - ')
            for l in clips))
    yes('A6 crops and speed: (1.5 - 0.1 - 0.2) / 2 long, hit at (0.9 - 0.1) / 2, stop at (1.3 - 0.1) / 2',
        any(l.startswith('CLIP FrostbiteSpiderProject.txt Attack_BiteLow length 0.6 hits 0.4 stop 0.6 ')
            for l in clips))
    yes('A6 a stop', any(l.startswith('CLIP DefaultMale.txt 1HM_AttackRight length 1.3 hits 0.3667 stop 1.2867 ')
                         for l in clips))
    yes('A6 a clip no event plays is not listed', not any(' Idle ' in l for l in clips))
    yes('A7 a creature\'s swing is the same for every hand, at its clip\'s own speed',
        'SWING FrostbiteSpiderProject.txt attackStart_Bite1 any length 1.1667 hits 0.6333 speed clip '
        'clips Attack_BiteHigh' in out)
    yes('A7 its stop ends a swing before its clip does',
        'SWING FrostbiteSpiderProject.txt attackStart_Bite2 any length 0.6 hits 0.4 speed clip clips Attack_BiteLow' in out)
    yes('A7 the people\'s attackStart with fists plays the hook the selector picks for iRightHandType 0',
        'SWING DefaultMale.txt attackStart fists length 1.0333 hits 0.5333 speed clip clips H2H_Hook' in out)
    yes('A7 with a sword: both forms of the right swing, over when the later is, at the weapon\'s speed; '
        'not the arm layer, which strikes no blow, nor the combo\'s left swing',
        'SWING DefaultMale.txt attackStart sword length 1.3 hits 0.3667 speed weapon '
        'clips 1HM_AttackRight|1HM_WalkAttackRight' in out)
    yes('A7 a hand the selector has no generator for plays nothing, and the hands alike are one line',
        'UNTIMED DefaultMale.txt attackStart dagger,waraxe,mace,greatsword,battleaxe,bow,staff,crossbow '
        'no clip with a blow among nothing' in out)
    yes('A16 a bash with a bow is the bow\'s own, which the graph picks by the left hand',
        'SWING DefaultMale.txt bashStart bow length 0.8333 hits 0.267 speed clip clips Bow_BlockBash' in out)
    yes('A16 a bash with nothing in the left hand is the one-handed one, a staff\'s with it',
        'SWING DefaultMale.txt bashStart fists,sword,dagger,waraxe,mace,greatsword,battleaxe,staff length 0.2667 hits 0.099 speed clip '
        'clips 1HM_BlockBash' in out)
    shots = sorted(l for l in out if l.startswith(('SHOT ', 'UNSHOT ')))
    yes('A17, A18 a bow\'s and a crossbow\'s draw and release, each its own, and no shot for the spider (%s)' % shots, shots == [
        'SHOT DefaultMale.txt attackRelease bow length 0.76 hits 0.0333 speed clip clips Bow_Release',
        'SHOT DefaultMale.txt attackRelease crossbow length 1.3767 hits 0.0667 speed clip clips CrossBow_Release',
        'SHOT DefaultMale.txt bowAttackStart bow length 1.6667 hits 0.3 speed clip clips Bow_DrawNock',
        'SHOT DefaultMale.txt crossbowAttackStart crossbow length 0.4 hits - speed clip clips CrossBow_Aim'])
    yes('A7 the whole dumps are gone', not any(l.startswith(('HKX ', 'HEX ')) for l in out))
    empty = os.path.join(tmp, 'Empty')
    os.makedirs(empty)
    FX.archive(os.path.join(empty, 'Skyrim - Meshes0.bsa'), [('meshes\\clutter', 'bucket.nif', b'x')])
    code, out, err = run(empty)
    yes('A8 no animation data says NONE and exits 0', code == 0 and any(l.startswith('NONE ') for l in out))

    # The table builder, over the same archives and a load order whose
    # Skyrim.esm has two races.
    def sub(tag, body):
        return tag + struct.pack('<H', len(body)) + body

    def z(text):
        return text.encode('latin-1') + bytes(1)

    def record(tag, fid, subs):
        body = b''.join(subs)
        return tag + struct.pack('<IIIII', len(body), 0, fid, 0, 0) + body

    def plugin(groups=b''):
        return record(b'TES4', 0, [sub(b'HEDR', struct.pack('<fII', 1.7, 0, 0x800))]) + groups

    def attack(event, flags):
        return [sub(b'ATKD', struct.pack('<fIfI', 1.0, 0, 0.0, flags) + bytes(28)), sub(b'ATKE', z(event))]

    races = [
        record(b'RACE', 0x13746, [sub(b'EDID', z('NordRace')), sub(b'MNAM', b''), sub(b'MODL', z('Actors\\Character\\Character Assets\\skeleton.nif')),
                                   sub(b'NAM3', b''), sub(b'MNAM', b''), sub(b'MODL', z('Actors\\Character\\DefaultMale.hkx')),
                                   sub(b'FNAM', b''), sub(b'MODL', z('Actors\\Character\\DefaultFemale.hkx')), sub(b'NAM4', b'')]
               + attack('attackStart', 0) + attack('bashStart', 0x02) + attack('attackPowerStartForward', 0x04)),
        record(b'RACE', 0x131f8, [sub(b'EDID', z('FrostbiteSpiderRace')), sub(b'NAM3', b''), sub(b'MNAM', b''),
                                   sub(b'MODL', z('Actors\\FrostbiteSpider\\FrostbiteSpiderProject.hkx')), sub(b'NAM4', b'')]
               + attack('attackStart_Bite1', 0) + attack('attackStart_Bite2', 0)),
    ]
    body = b''.join(races)
    group = b'GRUP' + struct.pack('<I', len(body) + 24) + b'RACE' + struct.pack('<iII', 0, 0, 0) + body
    for master in ['Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm']:
        with open(os.path.join(data, master), 'wb') as fh:
            fh.write(plugin(group if master == 'Skyrim.esm' else b''))
    plugins_txt = os.path.join(tmp, 'plugins.txt')
    with open(plugins_txt, 'w') as fh:
        fh.write('')
    tables = os.path.join(tmp, 'tables')
    os.makedirs(tables)
    out_json = os.path.join(tmp, 'attack-timings.json')

    def population(name, npcs):
        path = os.path.join(tmp, name)
        with open(path, 'w') as fh:
            json.dump({'npcs': npcs}, fh)
        return path

    # The spiders are kept; the Nord is not, and its female graph has no project.
    kept = population('kept.json', [{'race': '131f8:Skyrim.esm', 'female': False, 'keep': True},
                                    {'race': '13746:Skyrim.esm', 'female': True, 'keep': False}])
    r = subprocess.run([sys.executable, BUILDER, '--data', data, '--plugins', plugins_txt, '--out', out_json,
                        '--tables', tables, '--population', kept], capture_output=True, text=True)
    yes('A10 the builder ran and exited 0 (%s)' % (r.stdout + r.stderr).strip()[-400:], r.returncode == 0)
    table, built = {}, {}
    if r.returncode == 0:
        with open(os.path.join(tables, 'ATTACK_TIMINGS.json')) as fh:
            table = json.load(fh)
        with open(out_json) as fh:
            built = json.load(fh)
    spider_rows = table.get('actors\\frostbitespider\\frostbitespiderproject.hkx', {})
    yes('A10 a project is keyed by its file under meshes, as a race names it, and a creature\'s event has one row for any hand (%s)'
        % sorted(table), spider_rows.get('attackStart_Bite1') ==
        {'any': {'length': 1.1667, 'hits': [0.6333], 'speed': 'clip'}})
    people = table.get('actors\\character\\defaultmale.hkx', {}).get('attackStart', {})
    yes('A10 the people\'s attackStart has a row for each hand that swings, at the weapon\'s speed where it plays so (%s)'
        % people, people == {'fists': {'length': 1.0333, 'hits': [0.5333], 'speed': 'clip'},
                             'sword': {'length': 1.3, 'hits': [0.3667], 'speed': 'weapon'}})
    male = table.get('actors\\character\\defaultmale.hkx', {})
    yes('A17 the builder writes the shot\'s two events for the hand that draws (%s)' % sorted(male),
        male.get('bowAttackStart') == {'bow': {'length': 1.6667, 'hits': [0.3], 'speed': 'clip'}} and
        male.get('crossbowAttackStart') == {'crossbow': {'length': 0.4, 'hits': [], 'speed': 'clip'}} and
        male.get('attackRelease') == {'bow': {'length': 0.76, 'hits': [0.0333], 'speed': 'clip'},
                                      'crossbow': {'length': 1.3767, 'hits': [0.0667], 'speed': 'clip'}} and
        'attackRelease' not in spider_rows and 'bowAttackStart' not in spider_rows)
    yes('A10 the clips of each row and the hands with no swing are in the data file',
        built.get('projects', {}).get('actors\\character\\defaultmale.hkx', {}).get('clips', {}).get('attackStart', {})
        .get('sword') == ['1HM_AttackRight', '1HM_WalkAttackRight'] and
        built['projects']['actors\\character\\defaultmale.hkx']['untimed']['attackStart'].get('dagger')
        == 'no clip with a blow among nothing')
    yes('A10 the data file names the table by its path in the repository, never the folder it was built in (%s)'
        % built.get('table'), built.get('table') == os.path.relpath(os.path.join(tables, 'ATTACK_TIMINGS.json'), ROOT)
        .replace(os.sep, '/'))
    gaps = built.get('racesUntimed', {})
    nord = gaps.get('NordRace', [])
    yes('A11 a race whose every swing is timed has no gaps (%s)' % sorted(gaps), 'FrostbiteSpiderRace' not in gaps)
    yes('A11 the people swing attackStart, and with a dagger it has no row',
        {'graph': 'actors\\character\\defaultmale.hkx', 'hand': 'dagger', 'event': 'attackStart',
         'why': 'no swing of attackStart with dagger'} in nord and
        not any(g['hand'] in ('fists', 'sword') and g['graph'].endswith('defaultmale.hkx') for g in nord))
    yes('A11 with a crossbow the engine swings the race\'s bash, not a power bash nor attackStart',
        any(g['hand'] == 'crossbow' and g['event'] == 'bashStart' for g in nord) and
        not any(g['hand'] == 'crossbow' and g['event'] != 'bashStart' for g in nord))
    yes('A11 a graph the animation data has no project for is said so; the skeleton before NAM3 is no graph',
        any(g['graph'] == 'actors\\character\\defaultfemale.hkx' and g['why'].startswith('no project') for g in nord)
        and not any('skeleton' in g['graph'] for g in nord))
    r = subprocess.run([sys.executable, BUILDER, '--data', empty, '--plugins', plugins_txt, '--out', out_json,
                        '--tables', tables, '--population', kept], capture_output=True, text=True)
    yes('A12 with no animation data the builder stops and writes nothing',
        r.returncode == 1 and 'STOP. no attack is timed' in r.stdout)

    def stops(population_file):
        os.remove(os.path.join(tables, 'ATTACK_TIMINGS.json')) if os.path.isfile(os.path.join(tables, 'ATTACK_TIMINGS.json')) else None
        r = subprocess.run([sys.executable, BUILDER, '--data', data, '--plugins', plugins_txt, '--out', out_json,
                            '--tables', tables, '--population', population_file], capture_output=True, text=True)
        return r.returncode == 1 and not os.path.isfile(os.path.join(tables, 'ATTACK_TIMINGS.json')), r.stdout

    stopped, said = stops(population('nord-men.json', [{'race': '131f8:Skyrim.esm', 'female': False, 'keep': True},
                                                        {'race': '13746:Skyrim.esm', 'female': False, 'keep': True}]))
    yes('A13 kept men of a race whose female graph has no project do not stop it: they swing with the male graph (%s)'
        % said.strip().splitlines()[-1:], not stopped and 'would never swing' not in said)
    stopped, said = stops(population('nord.json', [{'race': '131f8:Skyrim.esm', 'female': True, 'keep': True},
                                                    {'race': '13746:Skyrim.esm', 'female': True, 'keep': True}]))
    yes('A13 a kept woman of a race whose female graph is not in the animation data stops the build, naming it (%s)'
        % said.strip().splitlines()[-1:], stopped and 'STOP. 1 race(s) of kept NPCs would never swing: NordRace (female) '
        '(its graph actors\\character\\defaultfemale.hkx is not in the animation data)' in said)
    yes('A13 a female creature of a race that names no female graph swings with the male one',
        'FrostbiteSpiderRace' not in said)
    stopped, said = stops(population('unknown.json', [{'race': '999:Skyrim.esm', 'female': False, 'keep': True}]))
    yes('A13 a kept NPC of a race the load order does not have stops it too', stopped and 'no race 999:Skyrim.esm' in said)
    stopped, said = stops(population('old.json', [{'keep': True}]))
    yes('A13 a population written before it named races stops it', stopped and 'names no race or sex' in said)
    stopped, said = stops(population('no-sex.json', [{'race': '131f8:Skyrim.esm', 'keep': True}]))
    yes('A13 a population written before it named the sex stops it', stopped and 'names no race or sex' in said)
    stopped, said = stops(os.path.join(tmp, 'none.json'))
    yes('A13 with no population it stops', stopped and 'STOP. no NPC population' in said)

AT = module('attack_timings8986', 'scripts', 'dev', 'attack_timings.py')


def made(hits, stop=None, length=1.0):
    triggers = [('HitFrame', h) for h in hits] + ([('attackStop', stop)] if stop is not None else [])
    return [{'index': 0, 'speed': 1.0, 'cropStart': 0.0, 'cropEnd': 0.0, 'triggers': triggers, 'duration': length}]


CLIPS = {'A': made([0.5]), 'B': made([0.52], 0.9), 'C': made([0.6]), 'D': made([0.3, 0.6]), 'L': made([])}
got = AT.swing([('A', None), ('B', None), ('L', None)], CLIPS)
yes('A9 hit frames within a frame agree; the swing is over at the later end; a clip with no blow is a layer (%s)' % got,
    got == {'length': 1.0, 'hits': [0.5], 'speed': 'clip', 'clips': ['A', 'B']})
yes('A9 hit frames more than a frame apart disagree',
    str(AT.swing([('A', None), ('C', None)], CLIPS)).startswith('blows disagree: '))
yes('A9 a different number of blows disagrees',
    str(AT.swing([('A', None), ('D', None)], CLIPS)).startswith('blows disagree: '))
yes('A9 one form at the weapon\'s speed and one at its own is no timing',
    AT.swing([('A', 'weaponSpeedMult'), ('B', None)], CLIPS) == 'played at its own speed and weaponSpeedMult')
yes('A9 a speed bound to anything but the weapon\'s is no timing',
    AT.swing([('A', 'fWerewolfAttackSpeed')], CLIPS) == 'played at fWerewolfAttackSpeed')
yes('A9 no clip with a blow', AT.swing([('L', None)], CLIPS) == 'no clip with a blow among L')


class Graph:
    events = ['attackStart_Bite', 'MoveStart']

    def transitions(self, event):
        return [1] if event == 'attackStart_Bite' else []


class Wolf:
    asked = []

    def behaviour(self, f):
        self.asked.append(f)
        return Graph()


wolf = Wolf()
got = AT.attack_events(wolf, ['Characters\\WolfCharacter.hkx', 'Character Assets\\skeleton.hkx',
                              'Behaviors Wolf\\WolfBehavior.hkx'])
yes('A14 a project whose behaviours sit in a folder of another name (the wolf\'s "Behaviors Wolf") has its attacks read (%s)'
    % got, got == {'attackstart_bite': 'attackStart_Bite'} and wolf.asked == ['Behaviors Wolf\\WolfBehavior.hkx'])

BUILD = module('build_attack_timings8986', 'scripts', 'dev', 'Build-AttackTimings.py')
flame = [('attackStart_R1', 0x08), ('attackStart_L1', 0x08), ('attackStart_PowerAttackForward1', 0x08 | 0x04)]
yes('A15 an unarmed creature whose every attack is flagged left (the flame atronach) swings them (%s)'
    % BUILD.picks(flame, 'fists'), BUILD.picks(flame, 'fists') == ['attackStart_R1', 'attackStart_L1'])
spider = [('AttackStart_RightState', 0x10), ('AttackStart_LeftStab', 0x10), ('AttackStart_Spin', 0x14)]
yes('A15 rotating attacks are standard (the dwarven spider); a rotating power attack is not',
    BUILD.picks(spider, 'fists') == ['AttackStart_RightState', 'AttackStart_LeftStab'])
nord = [('attackStartLeftHand', 0x08), ('attackStartDualWield', 0), ('attackStart_MC_1HMRight', 0)]
yes('A15 with a weapon in the right hand a left attack is not swung, a dual wield one is (%s)'
    % BUILD.picks(nord, 'sword'), BUILD.picks(nord, 'sword') == ['attackStart_MC_1HMRight'] and
    BUILD.picks(nord, 'staff') == ['attackStartDualWield', 'attackStart_MC_1HMRight'])

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
