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
  A7  a behaviour file where an event found more than one clip is dumped
      whole, and one where every event found one is not;
  A8  a data folder with no animation data says NONE and exits 0.

Read only, apart from its own temporary folder.
"""

import importlib.util
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LISTER = os.path.join(ROOT, 'scripts', 'dev', 'List-AttackAnimations.py')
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
    p = H.Pack()
    H.string_data(p, ['attackStop', 'attackStart'], ['iAttackVariant'])
    root = H.machine(p, '1HM_Behavior')
    H.graph(p, root)
    pick = p.add('hkbManualSelectorGenerator', 96)
    p.string(pick, 56, 'AttackPick')
    p.pointer(pick, 16, H.bindings(p, [('selectedGeneratorIndex', 0)]))
    p.pointer(pick, 64, H.clip(p, '1HM_AttackA'))
    p.pointer(pick, 72, H.clip(p, '1HM_AttackB'))
    out = H.transitions(p, [(1, 1, None, 0)])
    H.state(p, root, 0, 'Idle1HM', 0, H.clip(p, 'Idle1HM'), out)
    H.state(p, root, 1, 'AttackState', 1, pick)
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
    '23', '1', '3', 'Behaviors\\0_Master.hkx', 'Behaviors\\1HM_Behavior.hkx', 'Characters\\DefaultMale.hkx', '1',
    '1HM_AttackA', '0', '1', '0', '0', '1', 'HitFrame:0.5', '',
    '1HM_AttackB', '1', '1', '0', '0', '2', 'HitFrame:0.4', 'HitFrame:0.8', '',
    '10', '0', '1.2', '0', '0', '', '1', '1.4', '0', '0', '',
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
    yes('A5 the master\'s attackStart follows the reference into 1HM_Behavior',
        'EVENT DefaultMale.txt %s attackStart 1HM_AttackA|1HM_AttackB via MasterBehavior/WeaponState by iAttackVariant'
        % master_file in out)
    yes('A5 the 1HM file\'s own attackStart, with the variable that picks',
        'EVENT DefaultMale.txt %s attackStart 1HM_AttackA|1HM_AttackB via 1HM_Behavior/AttackState by iAttackVariant'
        % hm_file in out)
    clips = [l for l in out if l.startswith('CLIP ')]
    yes('A6 a clip at speed 1 with no crop: its length and hit frame',
        any(l.startswith('CLIP FrostbiteSpiderProject.txt Attack_BiteHigh length 1.1667 hits 0.6333 stop - ')
            for l in clips))
    yes('A6 crops and speed: (1.5 - 0.1 - 0.2) / 2 long, hit at (0.9 - 0.1) / 2, stop at (1.3 - 0.1) / 2',
        any(l.startswith('CLIP FrostbiteSpiderProject.txt Attack_BiteLow length 0.6 hits 0.4 stop 0.6 ')
            for l in clips))
    yes('A6 two hit frames', any(l.startswith('CLIP DefaultMale.txt 1HM_AttackB length 1.4 hits 0.4,0.8 ')
                                 for l in clips))
    yes('A6 a clip no event plays is not listed', not any(' Idle ' in l for l in clips))
    yes('A7 the file where an event found two clips is dumped whole',
        any(l.startswith('HKX %s ' % hm_file) for l in out) and
        any(l.startswith('HKX %s ' % master_file) for l in out))
    yes('A7 the spider, where each event found one clip, is not', not any(l.startswith('HKX ' + spider_file) for l in out))
    empty = os.path.join(tmp, 'Empty')
    os.makedirs(empty)
    FX.archive(os.path.join(empty, 'Skyrim - Meshes0.bsa'), [('meshes\\clutter', 'bucket.nif', b'x')])
    code, out, err = run(empty)
    yes('A8 no animation data says NONE and exits 0', code == 0 and any(l.startswith('NONE ') for l in out))

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
