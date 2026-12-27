"""Drive the two staff-copy watchers with local stores and a stand-in Discord.

The copies made before #6803 had no saved message id: the first look after
#4308 links each to a row still held, so it goes when that row goes, and
deletes each whose row is gone. Every other post in the staff channel is left
alone, and the look runs once per index (test_old_copies_*).
"""
import os
import sys
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401
import asyncio
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import discord

from staff_copy_fixture import Room


class Copies(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.folder = Path(scratch.name)
        env = patch.dict(os.environ, DISCORD_TOKEN='not-a-real-token',
                         THORNSWOOD_BOT_DATA=scratch.name)
        env.start()
        self.addCleanup(env.stop)
        import bot_reports
        import bot_moderation
        self.reports = bot_reports
        self.moderation = bot_moderation
        for mod, name, file in ((bot_reports, 'REPORT_LOOKED', 'report-copies-looked.json'),
                                (bot_moderation, 'MODERATION_LOOKED', 'moderation-copies-looked.json')):
            looked = patch.object(mod, name, str(self.folder / file))
            looked.start()
            self.addCleanup(looked.stop)
        self.room = Room()
        self.room.add('untracked notice')

    def run_watch(self, mod, watch, *steps):
        pending = iter(steps)
        stopped = False

        async def sleep(_):
            nonlocal stopped
            step = next(pending, None)
            if step is None:
                stopped = True
            else:
                step()

        async def ready():
            return None

        client = SimpleNamespace(user=SimpleNamespace(id=50), wait_until_ready=ready, is_closed=lambda: stopped,
                                 get_channel=lambda cid: self.room if cid == self.room.id else None)
        shim = SimpleNamespace(get_running_loop=asyncio.get_running_loop, sleep=sleep)
        with patch.object(mod, 'client', client), patch.object(mod, 'asyncio', shim), \
                patch.object(self.reports, '_trouble_channel', lambda: self.room):
            asyncio.run(watch())

    def test_report_deletion_after_restart(self):
        source = self.folder / 'inbox.json'
        records = [{'id': 'one', 'kind': 'help', 'title': 'Help at the ferry'},
                   {'id': 'two', 'kind': 'report', 'title': 'Kept report'}]
        def put(rows):
            source.write_text(json.dumps(rows), encoding='utf-8')
        put([])
        with patch.object(self.reports, 'REPORTS_FILE', str(source)), \
                patch.object(self.reports, 'REPORT_POSTS', str(self.folder / 'report-posts.json'), create=True):
            self.run_watch(self.reports, self.reports.watch_reports, lambda: put(records))
            self.assertEqual(set(self.room.posts), {1, 2, 3})
            # Start with a good snapshot, then encounter a malformed one.
            def broken():
                source.write_text('{', encoding='utf-8')
            self.run_watch(self.reports, self.reports.watch_reports, broken)
            self.assertEqual(set(self.room.posts), {1, 2, 3})
            put(records[1:])
            self.run_watch(self.reports, self.reports.watch_reports)
            self.assertEqual(set(self.room.posts), {1, 2})
            self.assertIn('Kept report', self.room.posts[2])

    def test_bad_report_index_leaves_details_in_the_inbox(self):
        source = self.folder / 'inbox.json'
        index = self.folder / 'report-posts.json'
        source.write_text('[]', encoding='utf-8')
        index.write_text('[]', encoding='utf-8')

        def add_report():
            source.write_text(json.dumps([
                {'id': 'one', 'kind': 'report', 'title': 'Private report detail'},
            ]), encoding='utf-8')

        with patch.object(self.reports, 'REPORTS_FILE', str(source)), \
                patch.object(self.reports, 'REPORT_POSTS', str(index)):
            self.run_watch(self.reports, self.reports.watch_reports, add_report)
        self.assertEqual(set(self.room.posts), {1, 2})
        self.assertIn('1 report', self.room.posts[2])
        self.assertNotIn('Private report detail', self.room.posts[2])
        self.assertEqual(index.read_text(encoding='utf-8'), '[]')

    def test_bad_moderation_index_reports_a_count_without_details(self):
        source = self.folder / 'moderation.log'
        index = self.folder / 'moderation-posts.json'
        source.write_text('', encoding='utf-8')
        index.write_text('{', encoding='utf-8')

        def add_action():
            action = dict(at='2026-02-01T00:00:00Z', did='kick', by=1, who=2,
                          why='Private moderation detail')
            source.write_text(json.dumps(action) + '\n', encoding='utf-8')

        with patch.object(self.moderation, 'MODERATION_LOGS', [('live', str(source))]), \
                patch.object(self.moderation, 'MODERATION_POSTS', str(index)):
            self.run_watch(self.moderation, self.moderation.watch_moderation, add_action)
        self.assertEqual(set(self.room.posts), {1, 2})
        self.assertIn('1 staff action', self.room.posts[2])
        self.assertNotIn('Private moderation detail', self.room.posts[2])
        self.assertEqual(index.read_text(encoding='utf-8'), '{')

    def test_moderation_expiry_after_restart(self):
        live = self.folder / 'live.log'
        site = self.folder / 'site.log'
        line = json.dumps(dict(at='2026-02-01T00:00:00Z', did='kick',
                               by=1, who=2, why='Routine review')) + '\n'
        live.write_text('', encoding='utf-8')
        site.write_text('', encoding='utf-8')
        def add():
            live.write_text(line, encoding='utf-8')
            site.write_text(line, encoding='utf-8')
        with patch.object(self.moderation, 'MODERATION_LOGS', [('live', str(live)), ('site', str(site))]), \
                patch.object(self.moderation, 'MODERATION_POSTS', str(self.folder / 'moderation-posts.json'), create=True):
            self.run_watch(self.moderation, self.moderation.watch_moderation, add)
            self.assertEqual(set(self.room.posts), {1, 2, 3})
            # A missing source is not proof that retention removed a row.
            live.unlink()
            self.run_watch(self.moderation, self.moderation.watch_moderation)
            self.assertEqual(set(self.room.posts), {1, 2, 3})
            live.write_text('', encoding='utf-8')
            self.run_watch(self.moderation, self.moderation.watch_moderation)
            self.assertEqual(set(self.room.posts), {1, 3})
            self.assertIn('Staff on the site', self.room.posts[3])


    # ---- the copies made before #6803 (#4308) ----------------------------
    def old_channel(self):
        """The staff channel as it stood before #6803: copies with no copy
        reference, for rows still held and for rows gone, and every other
        kind of post the bot makes there."""
        R, M = self.reports, self.moderation
        from bot_staff_channel import TROUBLE_HEAD
        held = [dict(id='h1', kind='help', **{'from': 'in game'}, by='Ann', title='Stuck under the bridge'),
                dict(id='h2', kind='report', by='Ben', about='Cid', discordId='1234',
                     title='Griefing at the mill'),
                dict(id='h3', kind='idea', by='Dee', title='More fish in the river')]
        gone = [dict(id='g1', kind='report', **{'from': 'in game on the dev server'}, by='Eve',
                     about='Fay', title='Took my sword'),
                dict(id='g2', kind='bug', by='Gus', title='The door will not open'),
                dict(id='g3', kind='report', by='Hal', about='Ida', title='Spam in chat'),
                dict(id='g4', kind='help', **{'from': 'in game'}, title='Lost my horse')]
        act = lambda did, **more: dict(at='2026-10-01T00:00:00Z', did=did, by=1, **more)
        lines = {
            'live': [act('kick', byName='Ivy', who=2, whoName='Jon', why='Shouting at the gate')],
            'dev': [],
            'site': [act('warn', byName='Oda', who=6, whoName='Pip', why='Rude in the forum')],
        }
        gone_actions = [('live', act('stuck', byName='Kai', why='from Whiterun to Riverwood.')),
                        ('live', act('gold', why='Lia handed 5000 gold to Max.')),
                        ('dev', act('idle', who=4, whoName='Ned', why='nothing from their game for too long')),
                        ('site', act('warn', byName='Oda', who=7, whoName='Quin', why='Spam in the forum'))]
        room = self.room
        ids = {'held': {}, 'gone': [], 'other': [room.serial]}
        for row in held:
            ids['held'][room.add(R.report_text(row)).id] = ('reports', row['id'])
        # An older wording of a held report, its title and sender the same.
        ids['held'][room.add('**Ben reported Cid on the site** (Discord 1234).\nGriefing at the mill').id] = (
            'reports', 'h2')
        for row in gone:
            ids['gone'].append(room.add(R.report_text(row)).id)
        for where, rows in lines.items():
            for row in rows:
                ids['held'][room.add(M.moderation_text(where, row)).id] = (where, json.dumps(row))
        for where, row in gone_actions:
            ids['gone'].append(room.add(M.moderation_text(where, row)).id)
        for text in [TROUBLE_HEAD + ' Ann on the live server: the connection dropped.',
                     '**Ann reported a problem in game**, on the board as #12.\nThe door is stuck',
                     '**Ann reported a problem in game on the dev server**, on the board as #14.\nCrash',
                     '**Ann reported a problem in Discord**, on the board as #13.\nCrash at the gate',
                     '**12 reports came in, from the site and the game,** since the last look.',
                     '**12 reports came in on the public report page** since the last look.',
                     '**12 staff actions on the live server** since the last look.',
                     '**3 reports remain in the site inbox.** Staff copies are paused.',
                     '**2 staff actions remain on live.** Staff copies are paused.',
                     '**Hold office:** Ann, Jarl of Whiterun, since 1 Oct.',
                     '**Two Jarls of one hold:** 2 accounts hold the Jarl role.',
                     '**Prayer to Mara from Ann**\nFor the harvest',
                     R.report_text(gone[2]) + R.copy_marker('0' * 32)]:
            ids['other'].append(room.add(text).id)
        # Somebody else's post that reads like a copy is not the bot's.
        ids['other'].append(room.add(R.report_text(gone[0]), author=99).id)
        return held, lines, ids

    def put_old(self, held, lines):
        files = {'reports': self.folder / 'inbox.json'}
        files['reports'].write_text(json.dumps(held), encoding='utf-8')
        for where, rows in lines.items():
            files[where] = self.folder / (where + '.log')
            files[where].write_text(''.join(json.dumps(r) + '\n' for r in rows), encoding='utf-8')
        return files

    def run_both(self, files):
        logs = [(w, str(files[w])) for w in ('live', 'dev', 'site')]
        with patch.object(self.reports, 'REPORTS_FILE', str(files['reports'])), \
                patch.object(self.reports, 'REPORT_POSTS', str(self.folder / 'report-posts.json')), \
                patch.object(self.moderation, 'MODERATION_LOGS', logs), \
                patch.object(self.moderation, 'MODERATION_POSTS', str(self.folder / 'moderation-posts.json')):
            self.run_watch(self.reports, self.reports.watch_reports)
            self.run_watch(self.moderation, self.moderation.watch_moderation)

    def index(self, name):
        return json.loads((self.folder / name).read_text(encoding='utf-8'))

    def test_old_copies_linked_or_deleted_and_nothing_else_touched(self):
        held, lines, ids = self.old_channel()
        files = self.put_old(held, lines)
        self.run_both(files)
        self.assertEqual(sorted(self.room.deleted), sorted(ids['gone']))
        for mid in list(ids['held']) + ids['other']:
            self.assertIn(mid, self.room.messages)
        # Each held copy is written down against its row, as a new copy is.
        R = self.reports
        sources = {'reports': R.source_key('reports', str(files['reports']))}
        sources.update({w: R.source_key(w, str(files[w])) for w in lines})
        reports, actions = self.index('report-posts.json'), self.index('moderation-posts.json')
        for mid, (where, row) in ids['held'].items():
            index = reports if where == 'reports' else actions
            self.assertEqual(index.get('old:%s:%d' % (sources[where], mid)),
                             {R.copy_key(row): {'channel': self.room.id, 'message': mid}})
        self.assertEqual(self.index('report-copies-looked.json'), [sources['reports']])
        self.assertEqual(self.index('moderation-copies-looked.json'),
                         sorted(sources[w] for w in ('live', 'dev', 'site')))

        # The look runs once per index: an old-shaped copy found after it is
        # not looked at again, and a held one goes when its row goes.
        late = self.room.add(R.report_text(dict(id='g9', kind='bug', title='Late'))).id
        self.put_old([held[0], held[2]], dict(lines, live=[]))
        self.run_both(files)
        h2 = [mid for mid, (w, row) in ids['held'].items() if row == 'h2']
        kick = [mid for mid, (w, row) in ids['held'].items() if w == 'live']
        for mid in ids['held']:
            if mid in h2 + kick:
                self.assertNotIn(mid, self.room.messages)
            else:
                self.assertIn(mid, self.room.messages)
        self.assertIn(late, self.room.messages)
        for mid in ids['other']:
            self.assertIn(mid, self.room.messages)
        self.assertFalse(any(name.startswith('old:%s:%d' % (sources['reports'], mid))
                             for mid in h2 for name in self.index('report-posts.json')))

    def test_new_unmarked_copy_and_wrong_channel_are_left_alone(self):
        files = self.put_old([], dict(live=[], dev=[], site=[]))
        text = self.reports.report_text(dict(id='old', kind='idea', title='Bridge'))
        later = self.room.add(text)
        del self.room.messages[later.id]
        later.id = self.reports.OLD_COPY_END
        self.room.messages[later.id] = later
        outside = self.room.add(text)
        outside.channel = Room(cid=93)
        blank = self.room.add('')
        self.run_both(files)
        for message in (outside, later, blank):
            self.assertIn(message.id, self.room.messages)
        self.assertFalse((self.folder / 'report-copies-looked.json').exists())

    def test_duplicate_renderings_do_not_expire_with_the_first_source(self):
        row = dict(id='one', kind='idea', title='Bridge')
        files = self.put_old([row, dict(row, id='two')], dict(live=[], dev=[], site=[]))
        old = self.room.add(self.reports.report_text(row))
        self.run_both(files)
        self.assertFalse((self.folder / 'report-copies-looked.json').exists())
        self.assertIn(old.id, self.room.messages)
        self.put_old([dict(row, id='two')], dict(live=[], dev=[], site=[]))
        self.run_both(files)
        self.assertIn(old.id, self.room.messages)
        self.put_old([], dict(live=[], dev=[], site=[]))
        self.run_both(files)
        self.assertNotIn(old.id, self.room.messages)

    def test_dev_copies_expire_without_reposting_dev_actions(self):
        action = dict(at='2026-10-01T00:00:00Z', did='kick', by=1, who=2,
                      byName='Guide', whoName='Visitor', why='testing', **{'from': 'site'})
        files = self.put_old([], dict(live=[], dev=[action], site=[]))
        old = self.room.add(self.moderation.moderation_text('dev', action))
        self.run_both(files)
        self.assertEqual(set(self.room.messages), {1, old.id})
        self.put_old([], dict(live=[], dev=[], site=[]))
        self.run_both(files)
        self.assertEqual(set(self.room.messages), {1})

    def test_old_copies_survive_a_partial_or_damaged_log(self):
        files = self.put_old([], dict(live=[], dev=[], site=[]))
        old = self.room.add('**Staff on the live server:** A kicked B: lost')
        for data in (b'{"did":"kick"', b'not json\n', b'null\n', b'\xff'):
            files['live'].write_bytes(data)
            self.run_both(files)
            self.assertIn(old.id, self.room.messages)
        files['live'].write_text('', encoding='utf-8')
        self.run_both(files)
        self.assertNotIn(old.id, self.room.messages)

    def test_old_copies_look_again_when_a_deletion_failed(self):
        source = self.folder / 'inbox.json'
        source.write_text('[]', encoding='utf-8')
        old = self.room.add(self.reports.report_text(dict(id='g1', kind='idea', title='Gone')))
        delete = old.delete

        async def refused():
            raise discord.Forbidden(SimpleNamespace(status=403, reason='Forbidden'),
                                    {'code': 50013, 'message': 'Missing Permissions'})
        old.delete = refused
        looked = self.folder / 'report-copies-looked.json'
        with patch.object(self.reports, 'REPORTS_FILE', str(source)), \
                patch.object(self.reports, 'REPORT_POSTS', str(self.folder / 'report-posts.json')):
            self.run_watch(self.reports, self.reports.watch_reports)
            self.assertIn(old.id, self.room.messages)
            self.assertFalse(looked.exists())
            old.delete = delete
            self.run_watch(self.reports, self.reports.watch_reports)
        self.assertNotIn(old.id, self.room.messages)
        self.assertTrue(looked.exists())


if __name__ == '__main__':
    unittest.main()
