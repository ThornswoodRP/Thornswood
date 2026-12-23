'use strict';

/*
  The invented data Preview-Site.js puts into its scratch copy of the site,
  so every page and every hub section has something on it to look at. Nothing
  here is about anybody: the names are made up, or are people out of Skyrim.
*/

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MINUTE = 60000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const PEOPLE = [
  ['200000000000000001', 'Corvus', ['Playtester'], [[1042, 'Brenna Iron-Hand']], 50, 0],
  ['200000000000000002', 'Sigrun', ['Playtester', 'Jarl of Whiterun'], [[1077, 'Hulda']], 69, 0.1],
  ['200000000000000003', 'Torvar', ['Playtester'], [[1101, 'Olaf Crow'], [1102, 'Varn']], 48, 0.2],
  ['100000000000000002', 'Edda', ['Playtester', 'Gamemaster'], [[1130, 'Sela Varo']], 93, 1],
  ['200000000000000005', 'Ilse', ['Playtester'], [[1188, 'Ilse of Falkreath']], 21, 2]
];

function write(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
}
function lines(rows) { return rows.map((r) => JSON.stringify(r)).join('\n') + '\n'; }
function day(t) {
  const d = new Date(t), two = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
}

/* root: the scratch copy's site folder. fixture: where the outside files go. */
function fill(root, fixture, now) {
  const data = path.join(root, 'data');
  const person = (i, c) => ({ pid: PEOPLE[i][3][c || 0][0], name: PEOPLE[i][3][c || 0][1], account: PEOPLE[i][0] });

  write(path.join(fixture, 'online.json'), { now: 8, max: 30, line: 0, full: false });
  write(path.join(data, 'from-bot', 'lists.json'), {
    at: new Date(now - 20 * MINUTE).toISOString(),
    known: [
      { title: 'Voice drops after a cell change', text: 'Going through a door can cut your voice for a few seconds. It comes back by itself.', where: ['Main', 'Dev'] },
      { title: 'Notice board paper does not scroll', text: 'A long paper on a board shows only its first page.', where: ['Dev'] },
      { title: 'Bedroll rest rate shows the bed rate', text: 'The rate shown is the bed\'s. What you rest is right.', where: ['Main'] }
    ],
    roadmap: { lanes: [
      { name: 'Being worked on', rows: [{ title: 'Notice boards by role', text: 'Boards for guards, courts and traders.' }, { title: 'Journals', text: 'Share one, or give it to somebody to read.' }] },
      { name: 'Next', rows: [{ title: 'Skill tree: more branches', text: 'More to choose in every class.' }, { title: 'Riding and lock picking as skill points', text: '' }] },
      { name: 'Later', rows: [{ title: 'Horses for hire', text: 'At the stables of each hold.' }, { title: 'Ships between the ports', text: '' }] }
    ] }
  });
  // The collection's address comes from the main feed, and the News page from
  // the notes of the releases below (github).
  write(path.join(root, 'feed', 'version', '00000001.json'), {
    collectionUrl: 'https://www.nexusmods.com/games/skyrimspecialedition/collections/7essxf', collectionRevision: 9
  });
  // The page as the site last wrote it, which it writes again from those notes
  // a minute after it starts.
  write(path.join(data, 'news.json'), {
    launcher: '1.3.250', collection: 'https://www.nexusmods.com/games/skyrimspecialedition/collections/7essxf/revisions/9',
    news: NOTES.map((n) => {
      const said = n[2].split('\n'), at = new Date(n[1]);
      return { date: at.toLocaleDateString('en-US', { timeZone: 'America/Denver' }).replace(/\//g, '-') + ' ' +
          at.toLocaleTimeString('en-US', { timeZone: 'America/Denver', hour: 'numeric', minute: '2-digit' }).replace(/\s/g, ' '),
        title: said[0], body: said.slice(1).filter((l) => !l.startsWith('- ')).join('\n'),
        details: said.filter((l) => l.startsWith('- ')).map((l) => l.slice(2)) };
    })
  });

  const uploads = path.join(root, 'uploads');
  fs.mkdirSync(uploads, { recursive: true });
  const shots = [['whiterun-dawn.webp', 'Sigrun', 'Whiterun at dawn', 'banner-1200.webp'],
                 ['riften-forge.webp', 'Torvar', 'The forge in Riften', 'banner-800.webp'],
                 ['falkreath-woods.jpg', 'Ilse of Falkreath', 'Falkreath woods', 'banner.jpg'],
                 ['bannered-mare.webp', 'Hulda', 'The Bannered Mare', 'banner-1600.webp']];
  const waiting = [['winterhold-road.webp', 'Edda', 'Snow on the Winterhold road', '', 'banner-800.webp'],
                   ['markarth-lights.webp', 'Brenna Iron-Hand', '', 'first one', 'banner-1200.webp']];
  shots.forEach((s) => fs.copyFileSync(path.join(root, 'public', s[3]), path.join(uploads, s[0])));
  waiting.forEach((s) => fs.copyFileSync(path.join(root, 'public', s[4]), path.join(uploads, s[0])));
  write(path.join(data, 'gallery.json'), shots.map((s, i) => ({ name: s[0], url: '/shot/' + s[0], by: s[1], alt: s[2], at: now - (i + 1) * DAY })));
  write(path.join(data, 'gallery-pending.json'), waiting.map((s, i) => ({ name: s[0], by: s[1], alt: s[2], note: s[3], from: s[1], at: now - (i + 1) * HOUR })));
  write(path.join(data, 'gallery-reports.json'), [{ id: 'previewreport1', name: shots[1][0], why: 'This one is mine.', from: 'Ilse', by: 'Ilse', at: now - 3 * HOUR }]);

  const linked = {}, roster = { who: {} };
  PEOPLE.forEach((p) => {
    linked[p[0]] = { id: p[0], name: p[1], handle: p[1].toLowerCase(), roles: p[2], profiles: p[3].map((c) => c[0]), chars: p[3].map((c) => ({ id: c[0] })),
                     first: now - p[4] * DAY, seen: now - p[5] * DAY, played: now - p[5] * DAY };
    p[3].forEach((c) => { roster.who[String(c[0])] = { name: c[1], account: p[0], at: now }; });
  });
  write(path.join(data, 'linked.json'), linked);
  write(path.join(data, 'roster.json'), roster);
  write(path.join(data, 'bans.json'), {
    '200000000000000005': { at: now - DAY, until: now + 6 * DAY, by: 'Halvard', why: 'Looting downed people', name: 'Ilse', scope: 'account', profiles: [1188] },
    'p:1909': { at: now - 3 * DAY, until: 0, by: 'Halvard', why: 'Duped gold', name: 'Grelod', scope: 'character', profiles: [1909] }
  });
  write(path.join(data, 'pk.json'), { 1102: { at: now - 4 * DAY, by: 'Halvard', byId: '1', why: 'Beheaded in Solitude', name: 'Varn', account: PEOPLE[2][0], from: 'the game' } });
  write(path.join(data, 'notes.json'), { '200000000000000003': [{ at: now - 5 * DAY, by: 'Edda', text: 'Asked twice about the forge fire.', from: 'the game' }] });

  const sid = (n) => 'preview-session-' + n;
  const sessions = [
    { session: sid(1), who: PEOPLE[4][0], name: 'Ilse', start: now - 2 * DAY - 5 * MINUTE, end: now - 2 * DAY, minutes: 5, version: '2026.12.14', channel: 'dev' },
    { session: sid(6), who: PEOPLE[2][0], name: 'Torvar', start: now - 4 * DAY, end: now - 4 * DAY + 130 * MINUTE, minutes: 130, profile: 1101, profiles: [1101], version: '2026.12.13', channel: 'main' },
    { session: sid(7), who: PEOPLE[2][0], name: 'Torvar', start: now - 3 * DAY, end: now - 3 * DAY + 45 * MINUTE, minutes: 45, profile: 1101, profiles: [1101], version: '2026.12.13', channel: 'main' },
    { session: sid(8), who: PEOPLE[2][0], name: 'Torvar', start: now - 2 * DAY, end: now - 2 * DAY + 8 * MINUTE, minutes: 8, version: '2026.12.14', channel: 'dev',
      issues: [{ blocking: true, text: 'An update did not install', plugin: '' }] },
    { session: sid(9), who: PEOPLE[1][0], name: 'Sigrun', start: now - 30 * HOUR, end: now - 30 * HOUR + 61 * MINUTE, minutes: 61, profile: 1077, profiles: [1077], version: '2026.12.15', channel: 'main' },
    { session: sid(2), who: PEOPLE[3][0], name: 'Edda', start: now - DAY - 250 * MINUTE, end: now - DAY, minutes: 250, profile: 1130, profiles: [1130], version: '2026.12.16', channel: 'main', keep: true, keptBy: 'Halvard' },
    { session: sid(3), who: PEOPLE[2][0], name: 'Torvar', start: now - 6 * HOUR, end: now - 6 * HOUR + 22 * MINUTE, minutes: 22, profile: 1101, profiles: [1101], version: '2026.12.15', channel: 'dev',
      trouble: 'The game crashed', troubleAt: 'bad', troubleFile: 'crash.log', troubleLine: 'Unhandled exception "EXCEPTION_ACCESS_VIOLATION" at 0x7FF6A1B2C3D4',
      issues: [{ blocking: true, text: 'A plugin does not match the server', plugin: 'Thornswood.esp', wantSize: 1204224, wantCrc: 305419896, wantIndex: 12 }], checks: [{ name: 'Load order', detail: 'Two plugins are the wrong way round' }] },
    { session: sid(4), who: PEOPLE[1][0], name: 'Sigrun', start: now - 5 * HOUR, end: now - 5 * HOUR + 89 * MINUTE, minutes: 89, profile: 1077, profiles: [1077], version: '2026.12.16', channel: 'main' },
    { session: sid(5), who: PEOPLE[0][0], name: 'Corvus', start: now - 53 * MINUTE, profile: 1042, profiles: [1042], version: '2026.12.16', channel: 'main' }
  ];
  write(path.join(data, 'sessions.json'), sessions);
  const clock = (t) => new Date(t).toISOString().slice(0, 19) + 'Z';
  sessions.slice(1).forEach((s) => {
    const logs = { 'launcher.log': '[' + clock(s.start) + '] Thornswood ' + s.version + ', Skyrim 1.6.1170\n[' + clock(s.start + 3000) + '] Join pass taken\n[' + clock(s.start + 30000) + '] Connected\n' };
    if (s.troubleFile) logs['crash.log'] = s.troubleLine + '\n';
    const sha256 = {};
    Object.keys(logs).forEach((n) => { sha256[n] = crypto.createHash('sha256').update(logs[n]).digest('hex'); });
    if (s.end) write(path.join(data, 'session-logs', s.session + '.json'), { who: s.who, at: s.end, bytes: Buffer.byteLength(Object.values(logs).join('')), sha256, resent: 0, logs });
  });
  ['', 'dev-'].forEach((which) => {
    const mine = sessions.filter((s) => (s.channel === 'dev') === !!which && s.profile);
    write(path.join(fixture, which + 'server.log'), mine.map((s) => '[' + clock(s.start + 30000) + '] connect profile ' + s.profile + '\n[' + clock(s.start + 31000) + '] spawn Whiterun\n' +
      (s.end ? '[' + clock(s.end) + '] disconnect profile ' + s.profile + '\n' : '')).join(''));
    const said = {};
    mine.forEach((s) => {
      const at = s.start + 5 * MINUTE, name = PEOPLE.filter((p) => p[0] === s.who)[0][3][0][1];
      [['say', 'Room for the night?', 0], ['say', 'Ten septims, then.', 7000], ['command', '/ooc back in a minute', 60000]].forEach((l) => {
        (said[day(at)] = said[day(at)] || []).push({ at: at + l[2], profileId: s.profile, name, kind: l[0], mode: l[0] === 'say' ? 'local' : '', proven: true, text: l[1] });
      });
    });
    Object.keys(said).forEach((d) => write(path.join(fixture, which + 'chat', d + '.jsonl'), lines(said[d])));
  });

  write(path.join(data, 'for-bot', 'inbox.json'), [
    { id: 'previewa1', kind: 'bug', title: 'Fell through the floor in Dragonsreach', detail: 'By the throne, right after the stairs.', by: 'Sigrun', at: now - 2 * HOUR, state: 'new', discordId: PEOPLE[1][0] },
    { id: 'previewa2', kind: 'idea', title: 'Bounties from guards on the board', detail: '', by: 'Torvar', at: now - 5 * HOUR, state: 'new', discordId: PEOPLE[2][0],
      replies: [{ text: 'Guards can pin one from their office soon.', by: 'Halvard', at: now - 4 * HOUR, state: 'sent' }] },
    { id: 'previewa3', kind: 'report', title: 'Looting a downed body without asking', about: 'Olaf Crow', detail: 'Outside the Bannered Mare.', by: 'Edda', at: now - 20 * HOUR, state: 'new', discordId: PEOPLE[3][0],
      targetPlace: { cell: 'Whiterun', pos: [2280, -1010, 40] }, nearbyChat: [{ at: now - 20 * HOUR, name: 'Olaf Crow', profile: 1101, kind: 'say', text: 'Finders keepers.' }] },
    { id: 'previewa4', kind: 'help', title: 'Stuck in a wall at Riverwood', detail: '', by: 'Brenna Iron-Hand', at: now - 22 * HOUR, state: 'taken', claimedBy: 'Halvard' },
    { id: 'previewa6', kind: 'ticket', ticket: 'playtest', title: 'Apply to be an alpha playtester: Ilse', detail: '', by: 'ilse', at: now - 3 * DAY, state: 'closed', closedAt: now - 2 * DAY, closedHow: 'its ticket closed in Discord', discordId: PEOPLE[4][0] },
    { id: 'previewa7', kind: 'problem', title: 'The torch in my hand went out indoors', detail: '', by: 'Sigrun', at: now - 26 * HOUR, state: 'new', issue: 8546, discordId: PEOPLE[1][0] },
    { id: 'previewa5', kind: 'idea', title: 'Flying mounts', detail: '', by: 'Ilse', at: now - 9 * DAY, state: 'closed', closedAt: now - 8 * DAY, closedBy: 'Halvard', discordId: PEOPLE[4][0] }
  ]);

  const holds = ['whiterun', 'solitude', 'riften', 'markarth', 'windhelm', 'falkreath', 'morthal', 'dawnstar', 'winterhold', 'ravenrock'];
  const economy = (scale) => {
    const days = {};
    for (let d = 0; d < 28; d++) {
      const at = days[day(now - d * DAY)] = {};
      holds.forEach((h, i) => {
        const n = (k) => Math.max(1, Math.round((40 - i * 3.6 + ((d * 7 + k * 5) % 9)) * scale));
        at[h] = { gathered: { 'ironore:Skyrim.esm': n(1), 'wheat:Skyrim.esm': n(2) }, crafted: { 'ironingot:Skyrim.esm': Math.ceil(n(3) / 2) },
                  bought: { 'bread:Skyrim.esm': Math.ceil(n(4) / 3) }, sold: { 'ironingot:Skyrim.esm': Math.ceil(n(5) / 3) }, hauled: { [holds[(i + 1) % holds.length]]: Math.ceil(n(6) / 8) } };
      });
    }
    return { at: now - 2 * MINUTE, today: day(now), days, names: { 'ironore:Skyrim.esm': 'Iron ore', 'wheat:Skyrim.esm': 'Wheat', 'ironingot:Skyrim.esm': 'Iron ingot', 'bread:Skyrim.esm': 'Bread' } };
  };
  write(path.join(data, 'economy.json'), { servers: { main: economy(1), dev: economy(0.1) } });

  const ledger = [
    { at: now - 26 * HOUR, kind: 'put', from: person(1), to: null, gold: 300, things: [], source: 'Strongbox', where: 'Whiterun' },
    { at: now - 7 * HOUR, kind: 'drop', from: person(4), to: null, gold: 500, things: [], source: 'the ground', where: 'Falkreath', flagged: true },
    { at: now - 5 * HOUR, kind: 'take', from: null, to: person(2), gold: 2400, things: [], source: 'a chest', where: 'Riften', flagged: true },
    { at: now - 3 * HOUR, kind: 'sale', from: person(3), to: null, gold: 0, things: [{ n: 'Wheat', desc: 'wheat:Skyrim.esm', c: 30 }], backGold: 90, backThings: [], source: 'The Free Skyrim Trading Company', where: 'Whiterun' },
    { at: now - 2 * HOUR, kind: 'trade', from: person(0), to: person(1), gold: 40, things: [], backGold: 0, backThings: [{ n: 'Iron ingot', desc: '5ace4:Skyrim.esm', c: 4 }], source: '', where: 'Whiterun' }
  ];
  const byDay = {};
  ledger.forEach((r) => (byDay[day(r.at)] = byDay[day(r.at)] || []).push(Object.assign({ server: 'main', flagged: false }, r)));
  Object.keys(byDay).forEach((d) => write(path.join(data, 'ledger', 'main-' + d + '.jsonl'), lines(byDay[d])));
  write(path.join(data, 'takeback.json'), { rows: [
    { id: 'previewt1', at: now - 4 * HOUR, server: 'main', pid: 1101, whoName: 'Olaf Crow', record: 'f:Skyrim.esm', name: 'gold', count: 2400, why: 'Duped from a chest', by: '1', byName: 'Halvard', state: 'done', took: 2400, answer: '', doneAt: now - 4 * HOUR + 20000 }
  ] });
}

/* The game server's side of the Live page: who is in the world, and an
   answer to each ask, given the way the game gives them. */
function world(live) {
  let done = [];
  const turn = () => {
    ['main', 'dev'].forEach((server) => {
      const people = server === 'dev' ? [] : [
        { pid: 1042, name: 'Brenna Iron-Hand', actor: 'ff000a01', account: PEOPLE[0][0], place: 'The Bannered Mare', cell: 'Whiterun', health: 100, silenced: 0 },
        { pid: 1077, name: 'Hulda', actor: 'ff000a02', account: PEOPLE[1][0], place: 'Whiterun', cell: 'Whiterun', health: 82, silenced: 0 },
        { pid: 1101, name: 'Olaf Crow', actor: 'ff000a03', account: PEOPLE[2][0], place: 'Riften', cell: 'Riften', health: 64, silenced: 12 }];
      const answer = live.liveTurn(server, { people, done: server === 'main' ? done : [] }, Date.now());
      if (server !== 'main') return;
      done = answer.waiting.map((a) => ({ id: a.id, ok: true, said: '', look: a.act !== 'look' ? undefined : {
        pid: a.pid, name: a.name, place: 'Whiterun', cell: 'Whiterun', pos: [2280, -1010, 40], health: 100, magicka: 90, stamina: 75, food: 60, drink: 55, rest: 80, temp: 70,
        cls: 'Guard', prof: 'Smith', gold: 214, pack: [{ name: 'Iron sword', record: '12eb7:Skyrim.esm', count: 1, worn: true }, { name: 'Bread', record: '65c97:Skyrim.esm', count: 3, worn: false }] } }));
    });
  };
  turn();
  setInterval(turn, 1500).unref();
}

/* GitHub's answers about the invented releases, for the installer's row and
   the collection's revision on the Download page and for the News page, or
   null for anything else asked. An answer with moved is a redirect there. */
const NOTES = [
  [250, '2026-12-16T20:05:00Z', 'Notice boards reworked\nPapers are on the board, and the rare actions are behind buttons.\n- Pin, read and take down from one page\n- Letters and parcels are unchanged'],
  [243, '2026-12-14T01:40:00Z', 'Bedrolls rest less than beds\n- A bedroll, a bed and an inn room rest at their own rates'],
  [231, '2026-12-06T16:12:00Z', 'Fishing poles\nCrude, fine and master poles.\n- Better poles bring in better fish'],
  [204, '2026-11-30T00:59:00Z', 'A new world\n- Every character starts again']
];
const MANIFEST = 'https://objects.githubusercontent.com/preview/manifest.json';
function github(p) {
  const file = (id, name, size) => ({ id, name, state: 'uploaded', size, digest: 'sha256:' + crypto.createHash('sha256').update('preview').digest('hex') });
  if (/\/deployments\?/.test(p)) return [{ id: 1, payload: { release: 'build-1.3.250' } }];
  if (/\/deployments\/1\/statuses/.test(p)) return [{ state: 'success' }];
  if (/\/releases\?/.test(p)) return [{ id: 1, tag_name: 'main-build-1.3.250', draft: false, published_at: '2026-12-16T20:05:00Z', body: '',
    assets: [file(1, 'Thornswood-Setup.exe', 88080384)] }].concat(NOTES.map((n) => ({ id: n[0], tag_name: 'build-1.3.' + n[0], name: 'Release build-1.3.' + n[0],
    draft: false, published_at: n[1], body: n[2], assets: n[0] === 250 ? [file(2, 'manifest.json', 100)] : [] })));
  if (/\/releases\/assets\/2$/.test(p)) return { moved: MANIFEST };
  if (p === new URL(MANIFEST).pathname) return { tag: 'build-1.3.250', collectionRevision: 9 };
  return null;
}

module.exports = { fill, github, world };
