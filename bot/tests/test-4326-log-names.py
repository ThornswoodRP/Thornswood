"""Exercise the bot's diagnostic formatting with synthetic members, offline."""
import os
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)

import ast
from pathlib import Path
from types import SimpleNamespace
import unittest

BOT = Path(__file__).resolve().parents[1]


class Member:
    def __init__(self, uid):
        self.id = uid
        self.guild = SimpleNamespace(name='Fixture guild')

    def __str__(self):
        return 'FixtureUsername'


class LogNames(unittest.TestCase):
    def test_diagnostics_keep_context_without_names(self):
        cases = {
            'bot_joins.py': ('join:',),
            'bot_tickets.py': ('could not add ', 'could not DM ',
                               'could not even DM ', 'ticket from ',
                               'could not confirm delivery of a site-only ticket',
                               'could not write down which ticket ',
                               'could not forget the half-written ticket '),
        }
        totals = {'bot_joins.py': 3, 'bot_tickets.py': 8}
        for file, prefixes in cases.items():
            tree = ast.parse((BOT / file).read_text(encoding='utf-8'))
            expressions = []
            for node in ast.walk(tree):
                if not (isinstance(node, ast.Call) and isinstance(node.func, ast.Name)
                        and node.func.id == 'log' and node.args):
                    continue
                if any(isinstance(part, ast.Constant) and isinstance(part.value, str)
                       and part.value.startswith(prefixes) for part in ast.walk(node.args[0])):
                    expressions.append(node)
            self.assertEqual(len(expressions), totals[file], file)
            for node in expressions:
                with self.subTest(file=file, line=node.lineno):
                    lines = []
                    env = dict(log=lines.append, member=Member(123), who=Member(456), m=Member(789),
                               said='number assigned', e=ValueError('fixture error'),
                               OPEN_TICKETS='fixture.json',
                               traceback=SimpleNamespace(format_exc=lambda: 'fixture traceback'))
                    eval(compile(ast.Expression(node), file, 'eval'), env)
                    line, = lines
                    self.assertNotRegex(line, 'FixtureUsername|FixtureActorName|FixtureMemberName')
                    self.assertRegex(line, r'\b(123|456|789)\b')
                    if file == 'bot_tickets.py' and ':' in line:
                        self.assertTrue(any(text in line for text in ('fixture error', 'fixture traceback', 'no thread')), line)


if __name__ == '__main__':
    unittest.main()
