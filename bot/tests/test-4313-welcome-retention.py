"""Use the real welcome and deletion paths with a stand-in channel and files."""
import os
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)

import asyncio
import io
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch

os.environ['DISCORD_TOKEN'] = 'not-a-real-token'

import discord
import bot_deletion
import bot_joins
import bot_tickets


class WelcomeRetention(unittest.TestCase):
    def test_expiry_and_deletion_request(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            self.run_scenario(root)

    def test_legacy_card_requires_one_exact_match(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            target, ambiguous, absent = (str(100000000000000000 + n) for n in range(1, 4))
            request = root / 'deletion-requests.json'
            request.write_text(json.dumps({'people': [{'discordId': i} for i in (target, ambiguous, absent)]}))

            def post(mid, who, *, author=42, text=None, filename='welcome.png'):
                return SimpleNamespace(id=mid, author=SimpleNamespace(id=author),
                                       content=text or f'<@{who}> came up the road.',
                                       attachments=[SimpleNamespace(filename=filename)], delete=AsyncMock())

            exact = post(21, target)
            others = [post(22, ambiguous), post(23, ambiguous), post(24, target, author=43),
                      post(25, target, text=f'Quote: <@{target}> came up the road.'),
                      post(26, target, filename='other.png'), post(27, target),
                      post(28, str(int(target) + 10))]
            cards = root / 'welcome-posts.json'
            cards.write_text(json.dumps({'27': {'member': target}}))

            async def history(**kwargs):
                for message in [exact, *others]:
                    yield message

            perms = SimpleNamespace(view_channel=True, read_message_history=False)
            room = SimpleNamespace(name='general', history=history, permissions_for=lambda _: perms)
            guild = SimpleNamespace(text_channels=[room], me=SimpleNamespace(id=42))
            def new_client():
                return SimpleNamespace(user=SimpleNamespace(id=42), guilds=[guild])

            pending = root / 'legacy-welcome-deletions.json'
            with patch.object(bot_joins, 'JOINS', str(root / 'joins.json')), \
                    patch.object(bot_joins, 'LEGACY_WELCOME_DELETIONS', str(pending)), \
                    patch.object(bot_joins, 'WELCOME_POSTS', str(cards)), \
                    patch.object(bot_deletion, 'DELETION_REQUESTS', str(request)), \
                    patch.object(bot_tickets, 'OPEN_TICKETS', str(root / 'tickets.json')):
                bot_deletion.apply_deletion_requests()
                self.assertFalse(request.exists())
                queued = json.loads(pending.read_text())
                self.assertEqual(set(queued), {target, ambiguous, absent})
                # An unavailable first scan cannot consume the account reference.
                with patch.object(bot_joins, 'client', new_client()):
                    asyncio.run(bot_joins.forget_legacy_welcomes())
                exact.delete.assert_not_called()
                self.assertEqual(json.loads(pending.read_text()), queued)

                # Restart with a fresh client and no original request to replay.
                self.assertIsNone(bot_deletion.apply_deletion_requests())
                perms.read_message_history = True
                others.append(post(queued[target] + 1, target))
                with patch.object(bot_joins, 'client', new_client()):
                    asyncio.run(bot_joins.forget_legacy_welcomes())
                exact.delete.assert_awaited_once()
                for message in others:
                    message.delete.assert_not_called()
                self.assertEqual(json.loads(pending.read_text()), {ambiguous: queued[ambiguous]})

    def test_indexed_cleanup_does_not_wait_for_legacy_history(self):
        async def scenario(root):
            started = asyncio.Event()
            release = asyncio.Event()
            deleted = asyncio.Event()
            legacy_deleted = asyncio.Event()
            legacy_member = '100000000000000001'
            indexed_member = '100000000000000002'
            pending = root / 'legacy-welcome-deletions.json'
            pending.write_text(json.dumps({legacy_member: 100}))
            cards = root / 'welcome-posts.json'
            cards.write_text(json.dumps({'22': {'guild': '1', 'member': indexed_member,
                                                'number': 2, 'channel': 12}}))

            async def delete_indexed():
                await started.wait()
                deleted.set()

            async def delete_legacy():
                legacy_deleted.set()

            async def history(**kwargs):
                started.set()
                await release.wait()
                yield SimpleNamespace(id=21, author=SimpleNamespace(id=42),
                                      content=f'<@{legacy_member}> came up the road.',
                                      attachments=[SimpleNamespace(filename='welcome.png')],
                                      delete=delete_legacy)

            perms = SimpleNamespace(view_channel=True, read_message_history=True)
            room = SimpleNamespace(name='general', history=history, permissions_for=lambda _: perms,
                                   get_partial_message=lambda _: SimpleNamespace(delete=delete_indexed))
            guild = SimpleNamespace(id=1, chunked=True, members=[], text_channels=[room], me=None)
            client = SimpleNamespace(user=SimpleNamespace(id=42), guilds=[guild],
                                     wait_until_ready=AsyncMock(), is_closed=lambda: False,
                                     get_channel=lambda _: room)
            with patch.object(bot_joins, 'client', client), \
                    patch.object(bot_joins, 'LEGACY_WELCOME_DELETIONS', str(pending)), \
                    patch.object(bot_joins, 'WELCOME_POSTS', str(cards)), \
                    patch.object(bot_joins, '_joins_read', return_value={'1': {'members': {}}}), \
                    patch.object(bot_joins, 'DATA_DIR', str(root)):
                watcher = asyncio.create_task(bot_joins.watch_join_numbers())
                try:
                    await asyncio.wait_for(started.wait(), timeout=2)
                    try:
                        await asyncio.wait_for(deleted.wait(), timeout=2)
                    except TimeoutError:
                        self.fail('indexed cleanup did not finish while legacy history was held open')
                    self.assertEqual(json.loads(cards.read_text()), {})
                    self.assertFalse(legacy_deleted.is_set())
                    release.set()
                    await asyncio.wait_for(legacy_deleted.wait(), timeout=2)
                    self.assertEqual(json.loads(pending.read_text()), {})
                finally:
                    watcher.cancel()
                    with self.assertRaises(asyncio.CancelledError):
                        await watcher

        with tempfile.TemporaryDirectory() as folder:
            asyncio.run(scenario(Path(folder)))

    def run_scenario(self, root):
        joins = root / 'joins.json'
        request = root / 'deletion-requests.json'
        cards = root / 'welcome-posts.json'
        deleted = []
        posts = {99: 'unrelated'}
        attempts = []
        room = SimpleNamespace(id=12)
        ids = iter((21, 22, 23, 24))

        async def send(text, **kw):
            mid = next(ids)
            posts[mid] = text
            return SimpleNamespace(id=mid, channel=room)

        def partial(mid):
            async def delete():
                attempts.append(mid)
                if mid not in posts:
                    raise discord.NotFound(SimpleNamespace(status=404, reason='Not found'), 'gone')
                del posts[mid]
                deleted.append(mid)
            return SimpleNamespace(delete=delete)

        room.send = send
        room.get_partial_message = partial
        guild = SimpleNamespace(id=1, name='Fixture', member_count=50, chunked=True, text_channels=[])
        avatar = SimpleNamespace(read=AsyncMock(return_value=b'image'))
        avatar.replace = lambda **kw: avatar
        first, second, third = [SimpleNamespace(id=n, guild=guild, display_name='Fixture',
                                               name='fixture', mention='Fixture', display_avatar=avatar)
                                for n in (100000000000000001, 100000000000000002, 100000000000000003)]
        guild.members = [first, second, third]
        client = SimpleNamespace(guilds=[guild], wait_until_ready=AsyncMock(),
                                 get_channel=lambda cid: room if cid == room.id else None)
        client.is_closed = lambda: False

        class Done(Exception):
            pass

        async def stop(_):
            raise Done

        def sweep():
            with self.assertRaises(Done):
                asyncio.run(bot_joins._watch_indexed_welcomes())

        with patch.object(bot_joins, 'JOINS', str(joins)), \
                patch.object(bot_joins, 'WELCOME_POSTS', str(cards), create=True), \
                patch.object(bot_joins, 'LEGACY_WELCOME_DELETIONS', str(root / 'legacy-welcome-deletions.json')), \
                patch.object(bot_joins, 'DATA_DIR', str(root)), \
                patch.object(bot_joins, 'client', client), \
                patch.object(bot_joins, 'by_name', return_value=room), \
                patch.object(bot_joins.card, 'render', side_effect=lambda *a: io.BytesIO(b'card')), \
                patch.object(bot_joins, 'asyncio', SimpleNamespace(
                    sleep=stop, get_running_loop=asyncio.get_running_loop)), \
                patch.object(bot_deletion, 'DELETION_REQUESTS', str(request)), \
                patch.object(bot_tickets, 'OPEN_TICKETS', str(root / 'tickets.json')):
            for member in (first, first, second, third):
                asyncio.run(bot_joins.on_member_join(member))
            self.assertEqual(set(posts), {99, 21, 22, 23, 24})
            guild.members = [second, third]
            rec = json.loads(joins.read_text())
            rec['1']['left'] = {str(first.id): 1}
            joins.write_text(json.dumps(rec))
            del posts[22]  # An earlier moderator removal is already complete.
            sweep()
            self.assertEqual(set(posts), {99, 23, 24})
            self.assertNotIn(str(first.id), json.loads(joins.read_text())['1']['members'])
            self.assertCountEqual(attempts, [21, 22])
            request.write_text(json.dumps({'people': [{'discordId': str(second.id)}]}))
            bot_deletion.apply_deletion_requests()
            self.assertFalse(request.exists())
            self.assertEqual(set(posts), {99, 23, 24})  # Startup has no Discord connection.
            sweep()
            sweep()
            self.assertEqual(set(posts), {99, 24})
            self.assertCountEqual(attempts, [21, 22, 23])
            self.assertCountEqual(deleted, [21, 23])
            self.assertIn(str(third.id), json.loads(joins.read_text())['1']['members'])


if __name__ == '__main__':
    unittest.main()
