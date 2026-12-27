"""
face-sliders.py, run by tests\\test-10406-face-sliders.js

Issue #10406. RaceMenu's list of extra face sliders, sliders\\human.ini, names
five for men, and half of a sixth, whose shapes are in no file, and one for
women twice. Build-ModMenus.py takes them out and writes the edit the launcher
makes on each machine. This runs that edit on a small list made up here, in
either line ending, and checks that the lines named go from their own section
and nothing else does, that a list without one of them is refused, and that
the launcher's recipe, the pack rules and the launcher's own list name the
same file. Reads only.
"""
import importlib.util
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
passed = failed = 0


def yes(name, value):
    global passed, failed
    print(('PASS  ' if value else 'FAIL  ') + name)
    passed, failed = passed + bool(value), failed + (not value)


def read(*path):
    with open(os.path.join(ROOT, *path), encoding='utf-8-sig') as f:
        return f.read()


spec = importlib.util.spec_from_file_location('menus', os.path.join(ROOT, 'scripts', 'mods', 'Build-ModMenus.py'))
M = importlib.util.module_from_spec(spec)
spec.loader.exec_module(M)

MALE = list(M.SLIDERS_OUT['Male'])
FEMALE = list(M.SLIDERS_OUT['Female'])
KEPT = 'Some_Width=16,Slider,Some_In,Some_Out'
JAW = 'CME_JawBackForward=16,Slider,None,RM_JawForward'


def listed(end, drop=None):
    # Every line in both sections: what is dead for men is not for women.
    lines = ['[Male]', KEPT] + MALE + FEMALE + ['', '[Female]'] + MALE + [KEPT] + FEMALE
    return end.join(line for line in lines if line != drop).encode() + end.encode()


for end, word in (('\r\n', 'Windows'), ('\n', 'Unix')):
    plain = listed(end)
    edits, said = M.edit_sliders(plain)
    made = M.apply(plain, sorted(edits)).decode()
    male, female = made.split('[Female]')
    yes('%s lines: the dead sliders for men go, and the jaw keeps the half it has' % word,
        male.split(end) == ['[Male]', KEPT, JAW] + FEMALE + ['', ''])
    yes('  for women only the age slider that is there twice goes',
        female.split(end) == [''] + MALE + [KEPT, ''])
    yes('  and every line still ends the same way', made.count(end) == made.count('\n'))

for line in MALE + FEMALE:
    try:
        M.edit_sliders(listed('\n', line))
        yes('a list without %s is refused' % line.split('=')[0], False)
    except SystemExit as e:
        yes('a list without %s is refused, by name' % line.split('=')[0], line in str(e))

row = [m for m in M.MENUS if m[5] is M.edit_sliders]
yes('the builder makes it from RaceMenu.bsa, as text', len(row) == 1 and row[0][1:3] == ('RaceMenu', 'RaceMenu.bsa') and row[0][6] == 'text')
path = row[0][4]
yes('it goes where the game reads the archive\'s own', path.lower() == 'data\\' + row[0][3])
recipe = read('launcher', 'app', 'FromGameModMenus.cs')
yes('the launcher has its recipe', 'MenuRecipe %s = new MenuRecipe' % row[0][0] in recipe and 'Path = "%s"' % M.cs(path) in recipe
    and row[0][0] in recipe[recipe.index('MenuRecipe[] Mods'):])
yes('the launcher knows the file as one it makes', '"%s"' % M.cs(path) in read('launcher', 'app', 'OwnGameKinds.cs'))
yes('no pack carries it', "'%s'" % path in read('scripts', 'release', 'Ship-Rules.ps1'))

print('\n%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
