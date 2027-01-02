'use strict';
/*
  The chat's connection, page side.

  Where the messages actually travel, and why here rather than through the game
  server: the voice service already relays them. It has since it was written.
  Look at the socket handler in voice-server.js:

      if (msg.t === 'chat') {
        ...
        for (const [, p] of peers) p.ws.send(out);
      }

  Everyone with the game open already holds that socket, the service already
  knows who they are, and it is plain JavaScript on the VPS that can be changed
  without recompiling anything. Going through the game server instead would
  mean a new packet type in skymp5-client, and skymp5-client is compiled.

  It runs in the page rather than in a plugin because the browser is where a
  WebSocket exists. SkyrimPlatform's own HttpClient can only poll.

  The page is served from file:///, which Chromium treats as a trustworthy
  origin, so it may open sockets anywhere. It opens only wss:// to the
  address the launcher gives it, since the join token goes with the handshake
  and the service refuses one over plain ws (#1304).
*/

(function () {
  if (window.thornswoodNet) return;

  var CFG = window.THORNSWOOD || {};
  var HOST = String(CFG.host || '');
  var PORT = Number(CFG.port || 7778);
  var ME   = Number(CFG.profileId || 0);
  var NAME = String(CFG.name || 'Traveller');
  // Who the voice service believes we are. Everything else on this socket,
  // chat included, hangs off the identity this establishes.
  var TOKEN = String(CFG.token || '');
  // Taken, so the page's settings do not keep a copy of it (#1821).
  CFG.token = '';
  /*
    ONE TOKEN, ONE TRY (#1322, #1337). TOKEN is one not yet used, or ''. It
    goes with the handshake, as the protocol after 'thornswood', and is spent
    on that try whatever comes of it: the service opens one connection with a
    token and refuses a handshake without one. A try with none asks the front
    for one ('token? <profile>' to thornswood-front, which asks the launcher
    through the folder push to talk uses) and waits for the backoff, and a
    token handed over by setToken or rejoinAs goes at once. SPENT is the last
    one used, because the front can hand the same string over again until the
    launcher has written a new one. It is only compared, never sent again or
    handed to anything else: the relay list comes on the roster (#1821), so no
    other page needs a token once the handshake has spent it.
  */
  var SPENT = '';

  // Elapsed time on the page, independent of system clock adjustments
  // (#6494). Older hosts without the Performance API have only Date.
  var heartbeatNow = typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? function () { return performance.now(); } : Date.now;

  // One bounded close report. The service's existing peer number correlates
  // it with the other end; never include a token, endpoint or message body.
  var missedConsoleReports = 0, missedSessionReports = 0;
  function heartbeatSummary(socket, reason, ev) {
    var s = socket && socket.heartbeat;
    if (!s || s.reported) return;
    s.reported = true;
    var line;
    try {
      var now = heartbeatNow();
      line = '[chat] heartbeat ' + JSON.stringify({ event:'voice_socket_closed', reason:reason,
        peer:s.peer, ageMs:Math.round(now-s.started), rxAgeMs:Math.round(now-s.heard),
        pingTx:s.pingTx, pongRx:s.pongRx, rxMessages:s.rxMessages,
        pingQueuedAgeMs:s.pingQueuedAt===null ? null : Math.round(now-s.pingQueuedAt),
        pongReadAgeMs:s.pongReadAt===null ? null : Math.round(now-s.pongReadAt),
        txMessages:s.txMessages, txAgeMs:Math.round(now-s.written),
        bufferedBytes:Number(socket.bufferedAmount)||0, closeCode:Number(ev && ev.code)||0,
        clean:!!(ev && ev.wasClean) });
    } catch (e) {
      // A disposed socket may no longer expose its counters.
      missedConsoleReports++;
      missedSessionReports++;
      return;
    }
    // The front log travels with the session. Either sink may already
    // have closed when the socket ends. Neither may prevent a reconnect.
    try { console.log(line); } catch (e) { missedConsoleReports++; }
    try { window.skyrimPlatform.sendMessage('thornswood-front', line); }
    catch (e) { missedSessionReports++; }
  }
  function sendFrame(socket, obj) {
    socket.send(JSON.stringify(obj));
    socket.heartbeat.txMessages++;
    socket.heartbeat.written = heartbeatNow();
  }

  // The colours of the approved chat drawing, one for each way of saying a line.
  var C_NAME  = '#e9d19b';
  var C_MINE  = '#d8c79a';
  var C_TEXT  = '#efe4cc';
  var C_ACT   = '#e6cf9a';
  var C_QUIET = '#b9b3a6';
  var C_SHOUT = '#f0c36a';
  var C_OOC   = '#a9b8c6';

  var ws = null;
  var tries = 0;
  var joined = false;
  var timer = null;
  var queue = [], enqueued = 0;
  // setName closes a joined socket on purpose. That close is not the server
  // being lost, so neither it nor the welcome after it is said. See setName.
  var renaming = false;
  // The connection was lost and it was said, so coming back is said too.
  var lostIt = false;

  // One socket, not two.
  //
  // The voice overlay reads the same connection for its speaking marks: the
  // service hands out a peer id per socket, and a second one from the same
  // game would show up as a second person in the room and double every line
  // in the chat. So this file owns the connection and anything else that
  // wants it subscribes here.
  var listeners = [];
  var peerId = 0;

  function fanout(msg) {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](msg); } catch (e) {
        try { console.log('[chat] listener threw: ' + e); } catch (e2) { }
      }
    }
  }

  /*
    WHAT VOICE MISSED BEFORE IT GOT ON (#1924).

    Nothing orders this socket joining the room against the game's voice
    overlay getting on it. The socket joins as soon as it has a token: at
    the character choice, for somebody waiting in line (#481, #1142), and
    otherwise whenever the launcher hands one over. The overlay gets on when
    the voice plugin first configures it.

    The service sends a connection its whole view once, { t: 'pos' } on the
    first tick after it joins, and from then on only the rows that changed
    ({ t: 'moved' }, the note over the tick in voice/voice-server.js). So
    an overlay that got on after that first tick never held anybody
    standing still, itself included: no speaking marks until it moved, and
    the party strip reading the same empty table. So the view is kept as
    the overlay would have kept it, the last whole one with every change
    since applied, and board hands it over as one whole view. A staff
    silence is kept until it is lifted, since it is told to every
    connection once and the rows carry it only when they change. Each of
    these replaces what it says rather than adding to it, so none of them
    grows. A new connection starts with nothing kept. Once voice is on,
    nothing is kept: it hears everything from then on, across reconnects.

    The rosters, offers and candidates the room sent this connection were
    kept too, for the WebRTC client the overlay used to be (#1869). That
    went in #7002, and this socket joins as carrying no voice, so nothing
    builds a connection to it and none of those are anybody's here.
  */
  var heldView = null;
  var heldViewAt = 0;
  var heldHush = {};
  var boarded = false;

  function keep(msg) {
    if (boarded) return;
    if (msg.t === 'pos') {
      /*
        The view is keyed by profile id (viewsOf in voice/voice-server.js),
        so each key is read as that number, and a key that is not one names
        nobody and is left out. A name from the message is never written
        onto the table, so one like __proto__ cannot change what the table
        is (#6006).
      */
      heldView = {};
      var whole = msg.who || {};
      for (var w in whole) {
        if (!Object.prototype.hasOwnProperty.call(whole, w)) { continue; }
        var wid = Number(w);
        if (wid) { heldView[wid] = whole[w]; }
      }
      heldViewAt = msg.at;
      return;
    }
    if (msg.t === 'moved') {
      // The service sends a connection its whole view before any change to
      // it, so there is always one here to apply this to.
      if (!heldView) return;
      // A row already held comes with only the fields that changed, so it
      // is merged into a copy of the one held (#5358). Keyed by profile id
      // as above; the copy has no prototype, so a field the message names
      // __proto__ is only a field on it (#6006).
      var rows = msg.who || {};
      for (var r in rows) {
        if (!Object.prototype.hasOwnProperty.call(rows, r)) { continue; }
        var rid = Number(r);
        if (!rid) { continue; }
        heldView[rid] = Object.assign(Object.create(null), heldView[rid], rows[r]);
      }
      var gone = msg.gone || [];
      for (var g = 0; g < gone.length; g++) { delete heldView[Number(gone[g])]; }
      heldViewAt = msg.at;
      return;
    }
    if (msg.t === 'hush') {
      var pid = Number(msg.profileId) || 0;
      if (!pid) return;
      if (msg.on) { heldHush[pid] = msg; } else { delete heldHush[pid]; }
      return;
    }
  }

  function forget() {
    heldView = null;
    heldViewAt = 0;
    heldHush = {};
  }

  function chat() { return window.thornswoodChat; }

  /*
    How one chat line is drawn, by what kind of line it is.

    A plain line arrives as say. /me and /do are actions and read as one.
    A whisper is dimmer. A shout says so. An /ooc is in brackets. A line
    with no kind, from an older service, is the name and then the words.
    A kind this page has never heard of is drawn as a plain line.
  */
  function partsFor(msg) {
    var who = String(msg.name || '').trim() || 'Someone';
    var mine = ME && Number(msg.profileId) === ME;
    var nc = mine ? C_MINE : C_NAME;
    var said = String(msg.text || '');
    var kind = String(msg.kind || '');
    if (kind === 'me') {
      return [{ text: '* ' + who + ' ', color: nc }, { text: said, color: C_ACT }];
    }
    if (kind === 'do') {
      return [{ text: '* ' + said + ' ', color: C_ACT }, { text: '(' + who + ')', color: nc }];
    }
    if (kind === 'whisper') {
      return [{ text: who + ' whispers: ', color: nc }, { text: said, color: C_QUIET }];
    }
    if (kind === 'shout') {
      return [{ text: who + ' shouts: ', color: nc }, { text: said, color: C_SHOUT }];
    }
    if (kind === 'ooc') {
      return [{ text: '(( ' + who + ': ' + said + ' ))', color: C_OOC, tone: 'ooc' }];
    }
    return [{ text: who + ': ', color: nc }, { text: said, color: C_TEXT, tone: 'local' }];
  }

  /*
    A line the server wrote (#4240): a notice, an answer to a command, a
    roll. The voice service sends these from 0 with profile 0, and every
    person's line carries the peer the service gave their socket, which
    starts at 1, so the sender is the one thing a person cannot copy.

    These were drawn by partsFor, as "Thornswood: " and the words, the same
    runs as a person's line. A character's name is whatever was typed in
    the game's name box, so a character called Thornswood typing "Ada rolls
    20: 20" drew the same line a real roll does. Now the server's name is
    a run carrying SERVER_MARK, which thornswood-bridge.js draws framed and
    shaded. partsFor never puts a class on a run, and no text can draw a
    frame, so whatever name or words a person picks, their line cannot look
    like this one.

    Somebody of a world event speaks from 0 too (#10494), with an actor. Theirs
    is somebody's line: their name and what they say, with no frame.

    A party, faction, business or staff line and a roll carry no frame. Their
    colours are what a person cannot copy: partsFor never uses one of them.
  */
  var SERVER_MARK = 'ts-server';
  function fromServer(msg) {
    return !Number(msg.from) && !Number(msg.profileId) && !Number(msg.actor);
  }
  var lootRows = [];
  var lootTimer = 0, lootSignature = "";
  function drawLoot() {
    if (typeof document === 'undefined') return;
    var now = Date.now();
    lootRows = lootRows.filter(function (row) { return row.until > now; });
    var signature = lootRows.map(function (row) { return row.name + ':' + row.count; }).join('|');
    if (signature === lootSignature) return;
    lootSignature = signature;
    var host = document.getElementById('ts-corner-loot');
    if (!host && lootRows.length) {
      host = document.createElement('div');
      host.id = 'ts-corner-loot';
      host.style.cssText = '--p:min(calc(100vw / 1280),calc(100vh / 720));position:fixed;left:calc(28 * var(--p));top:calc(70 * var(--p));max-width:33%;z-index:2147482900;pointer-events:none;display:flex;flex-direction:column;align-items:flex-start;gap:calc(3 * var(--p));font:max(12px,calc(14 * var(--p))) Georgia,serif;color:#efe4cb;text-shadow:0 1px 3px #000';
      document.body.appendChild(host);
    }
    if (host) {
      host.textContent = '';
      // Newest at the top, each one below it fainter.
      lootRows.slice().reverse().forEach(function (row, i) {
        var line = document.createElement('div'), n = document.createElement('span');
        line.textContent = row.name + ' ';
        n.textContent = '\u00d7 ' + row.count;
        n.style.color = '#e9d19b';
        line.appendChild(n);
        line.style.cssText = 'padding:calc(3 * var(--p)) calc(14 * var(--p)) calc(3 * var(--p)) calc(10 * var(--p));background:linear-gradient(90deg,rgba(12,10,8,.72),transparent);border-left:2px solid #c6aa6d;opacity:' + Math.max(.28, 1 - i * .18);
        host.appendChild(line);
      });
      host.hidden = !lootRows.length;
    }
    if (!lootRows.length && lootTimer) { clearInterval(lootTimer); lootTimer = 0; }
  }
  function showLoot(text) {
    var parsed = /^(.*) × (\d+)$/.exec(String(text || ''));
    if (!parsed || !parsed[1] || !Number.isSafeInteger(Number(parsed[2]))) return;
    var name = parsed[1], count = Number(parsed[2]), now = Date.now();
    var row = lootRows.find(function (entry) { return entry.name === name && entry.until > now; });
    if (row) {
      row.count += count;
      row.until = now + 6000;
      lootRows.push(lootRows.splice(lootRows.indexOf(row), 1)[0]);
    } else {
      lootRows.push({name:name, count:count, until:now + 6000});
      if (lootRows.length > 6) lootRows.shift();
    }
    if (!lootTimer) lootTimer = setInterval(drawLoot, 1000);
    drawLoot();
  }

  var CHANNEL_COLOURS = { party: '#9fcf92', staff: '#e9a27a', faction: '#c7a3e6', business: '#e8b46a', roll: '#b7d0a0' };
  // The colours Settings offers to change, as they come.
  if (chat()) {
    chat().colours = { local: C_TEXT, party: CHANNEL_COLOURS.party, faction: CHANNEL_COLOURS.faction,
                       business: CHANNEL_COLOURS.business, ooc: C_OOC, staff: CHANNEL_COLOURS.staff };
  }
  function privateChannel(msg) {
    var name = String(msg.channel || '');
    return fromServer(msg) && Object.prototype.hasOwnProperty.call(CHANNEL_COLOURS, name) ? name : '';
  }
  /* The group a faction or business line is for: '[The Bee] Ada: words'. */
  function groupIn(channel, text) {
    var m = channel === 'faction' || channel === 'business' ? /^\[([^\]]+)\] /.exec(String(text || '')) : null;
    return m ? m[1] : '';
  }
  function serverParts(msg) {
    var channel = privateChannel(msg), text = String(msg.text || '');
    if (channel === 'party') {
      var cut = text.indexOf(': ');
      return [{ text: '[Party] ' + (cut < 0 ? '' : text.slice(0, cut + 2)), color: CHANNEL_COLOURS.party, tone: 'party' },
              { text: cut < 0 ? text : text.slice(cut + 2), color: C_TEXT }];
    }
    if (channel) { return [{ text: text, color: CHANNEL_COLOURS[channel], tone: channel }]; }
    return [{ text: 'Thornswood', color: C_NAME, type: [SERVER_MARK] },
            { text: ' ' + text, color: C_TEXT }];
  }

  /* The factions, courts and businesses this character is in and may read,
     from the Office pages' view: the chat's tabs and the channel label's
     menu. A row marked staff is one they are not in. */
  function groups() {
    var kit = window.thornswoodMenuKit, v = kit && kit.state.groups;
    if (!v) return [];
    return v.rows.filter(function (b) { return b.read && !b.staff && b.name; })
      .map(function (b) { return { kind: b.kind === 'business' ? 'business' : 'faction', name: String(b.name) }; });
  }

  /* When a staff silence on this character ends, for the channel label. */
  var hushUntil = 0;

  /*
    WHAT IS WAITING TO GO. A line typed while the chat is down is shown in the
    box at once, dim and marked, as it will read when it is sent, and goes from
    there when it is. What a key or a button sent is not shown: it is not a
    line anybody wrote.
  */
  var SAID_AS = { me: 'me', 'do': 'do', w: 'whisper', whisper: 'whisper', s: 'shout', shout: 'shout',
                  y: 'shout', yell: 'shout', ooc: 'ooc', o: 'ooc' };
  function heldParts(text) {
    var m = /^\/(\S+)\s*([\s\S]*)$/.exec(text);
    if (!m) { return partsFor({ name: NAME, profileId: ME, text: text }); }
    var word = m[1].toLowerCase();
    if (Object.prototype.hasOwnProperty.call(SAID_AS, word)) {
      return partsFor({ name: NAME, profileId: ME, kind: SAID_AS[word], text: m[2] });
    }
    if (word === 'p') { return serverParts({ channel: 'party', text: NAME + ': ' + m[2] }); }
    return [{ text: text, color: C_QUIET }];
  }
  function showWaiting() {
    var c = chat();
    if (!c || !c.waiting) return;
    c.waiting(queue.filter(function (item) { return item.told && !item.press; })
      .map(function (item) { return heldParts(item.text); }));
  }

  /* The one line above a head. Your own uses the local character, because
     the form id the server has may not be the one this machine is playing. */
  function showHead(msg) {
    // Somebody of a world event has more to say than one line (heads, #10494).
    var heads = msg && (msg.heads || (msg.head ? [msg.head] : []));
    if (!heads || !heads.length) return;
    var mine = ME && Number(msg.profileId) === ME;
    var who = mine ? 'self' : String(Number(msg.actor) || 0);
    if (who === '0') return;
    try {
      window.skyrimPlatform.sendMessage('thornswood-front', 'head:' + JSON.stringify({
        who: who, text: String(heads[0]), next: heads.slice(1).map(String), profile: Number(msg.profileId) || 0
      }));
    } catch (e) { }
  }

  /*
    P'S TWO VOICE AS WORDS SWITCHES, SAID TO THE VOICE SERVICE (#7845).
    Kept on the character by the gamemode and handed here with the P view
    (setCaptions below, from the social block's panel script). The service
    keeps them for the profile only while one of its connections is open
    and forgets them when the last closes, so they are said on every
    welcome and again whenever either changes. Until the view has come
    there is nothing to say: the service starts every profile at the same
    two starting states, sharing off and seeing on.
  */
  var captionChoice = null;   // { share, see } from the view, or null
  var captionSaid = '';       // what this connection was last told
  function sayCaptions() {
    if (!captionChoice || !ws || !joined || ws.readyState !== 1) return;
    var sig = JSON.stringify(captionChoice);
    if (sig === captionSaid) return;
    try {
      sendFrame(ws, { t: 'captions', share: captionChoice.share, see: captionChoice.see });
      captionSaid = sig;
    } catch (e) {
      // Not said: captionSaid keeps the old value, so the next welcome or
      // change says it.
    }
  }
  function setCaptions(c) {
    c = c || {};
    captionChoice = { share: c.share === true, see: c.see !== false };
    sayCaptions();
  }

  function note(text) {
    var c = chat();
    if (c) c.add(serverParts({ text: text }), 'plain');
  }

  /*
    Through Caddy, the only way in (#1304): a base of https://... gives
    wss://. The raw port this fell back to without a base is shut, and the
    service refuses a join token over plain ws, so anything that is not
    https is no address at all.
  */
  function url() {
    var b = String(CFG.base || '').replace(/\/+$/, '');
    // Each dedicated trusted ingress belongs only to its canonical channel.
    // Ignore stale cross-channel keys, custom routes and legacy launchers.
    var direct = 'wss://dev-signal.thornswood.net:44789/voice-dev/';
    var mainDirect = 'wss://main-signal.thornswood.net:44789/voice/';
    var canonicalHost = String(CFG.host || '').toLowerCase() === 'play.thornswood.net';
    var port = Number(CFG.port);
    if (canonicalHost && port === 7789 &&
        b === 'https://thornswood.net/voice-dev' && CFG.socket === direct) return direct;
    if (canonicalHost && port === 7778 &&
        b === 'https://thornswood.net/voice' && CFG.socket === mainDirect) return mainDirect;
    if (b.indexOf('https://') === 0) { return 'wss://' + b.slice(8) + '/'; }
    return '';
  }

  function connect() {
    if (!HOST) { note('No server address, so the chat is off.'); return; }
    if (!url()) { note('No secure address for the chat from the launcher, so the chat is off.'); return; }
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;

    if (!TOKEN) {
      try { window.skyrimPlatform.sendMessage('thornswood-front', 'token? ' + ME); } catch (e) { }
      retry();
      return;
    }
    var token = TOKEN;
    SPENT = token;
    TOKEN = '';
    var socket;
    try {
      socket = new WebSocket(url(), ['thornswood', token]);
      var started = heartbeatNow();
      socket.heartbeat = { started:started, opened:started, heard:started, written:started, peer:0,
        pingTx:0, pongRx:0, pingQueuedAt:null, pongReadAt:null, rxMessages:0, txMessages:0, reported:false };
      ws = socket;
    } catch (e) {
      retry();
      return;
    }

    socket.onopen = function () {
      if (ws !== socket) return;
      // Not tries = 0 here: a join the service refuses opens first and is
      // closed straight after, and resetting on the open made that a retry
      // every second for as long as the token was refused (issue #409). The
      // welcome is what says we are in.
      joined = false;
      socket.heartbeat.opened = heartbeatNow();
      // Carrying no voice, from the first roster on: the launcher holds
      // the voice (#7002), so no launcher builds a connection to this
      // socket that nothing here would ever answer (#1925).
      var join = { t: 'join', profileId: ME, name: NAME, voice: false };
      try {
        sendFrame(ws, join);
      } catch (e) { }
    };

    socket.onmessage = function (ev) {
      if (ws !== socket) return;
      socket.heartbeat.heard = heartbeatNow();
      socket.heartbeat.rxMessages++;
      var msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (!msg || !msg.t) return;
      if (msg.t === 'pong') {
        socket.heartbeat.pongRx++;
        socket.heartbeat.pongReadAt = socket.heartbeat.heard;
        return;
      }

      if (msg.t === 'welcome') {
        // A connection joins once. Both clients use a positive Int32 peer.
        if (joined || !Number.isInteger(msg.peer) || msg.peer <= 0 || msg.peer > 2147483647) return;
        tries = 0;
        joined = true;
        peerId = msg.peer;
        socket.heartbeat.peer = peerId;
        forget();
        fanout(msg);
        // A new connection is a profile the service knows nothing of.
        captionSaid = '';
        sayCaptions();
        var wasLost = lostIt;
        renaming = lostIt = false;
        // Anything typed while the socket was down goes now rather than being
        // lost, which is what an unacknowledged send would have been, unless
        // it has waited too long to mean what it meant (HELD_MS, #4884).
        var now = Date.now(), stale = [];
        while (queue.length) {
          var item = queue.shift();
          if (now - item.at > HELD_MS) { stale.push(item); continue; }
          try { sendFrame(ws, chatFrame(item)); }
          catch (e) { break; }
        }
        showWaiting();
        var told = unsent(stale, function (n) {
          return waiting(n) + ' not sent: older than ' + (HELD_MS / 1000) + ' seconds.';
        });
        if (wasLost && !told) note('Chat is back.');
        return;
      }

      // A line above a head, with nothing in the box. An emote uses this.
      // Staff silence uses headclear so a line already up does not sit
      // out its six seconds.
      if (msg.t === 'head') {
        showHead({ head: msg.text, profileId: msg.profileId, actor: msg.actor });
        return;
      }
      /*
        What somebody said on voice, as words (#7845, the service's half is
        #2475). Drawn over the speaker's head as a typed line is, and gone
        when that line would go. Never in the chat box: captions are kept
        nowhere. The service sends one only to who could hear it, and not
        to anybody who switched seeing words off or muted that speaker.
      */
      if (msg.t === 'caption') {
        showHead({ head: msg.text, profileId: msg.profileId, actor: msg.actor });
        return;
      }
      if (msg.t === 'headclear') {
        try {
          window.skyrimPlatform.sendMessage('thornswood-front',
            'headclear:' + (Number(msg.profileId) || 0));
        } catch (e) { }
        return;
      }

      // Anything that is not chat belongs to whoever else is on this socket,
      // and what voice needs is kept until it is on (keep).
      if (msg.t === 'hush' && ME && Number(msg.profileId) === ME) {
        hushUntil = msg.on ? Date.now() + (Number(msg.remainingMs) || 0) : 0;
      }
      if (msg.t !== 'chat') { keep(msg); fanout(msg); return; }

      /*
        The line at the menu (#481): the game server's word on this person's
        place, or that it is their turn, as data. Only the service itself
        sends from 0, and only the gamemode names a line 'Thornswood line',
        so no person can send one. Handed to the character choice page as
        { t: 'line', ... } and never drawn in the chat.
      */
      if (!Number(msg.from) && !Number(msg.profileId) && msg.name === 'Thornswood line') {
        var said = null;
        try { said = JSON.parse(String(msg.text || '')); } catch (e) { said = null; }
        if (said && typeof said === 'object') {
          // Moved out of the world for being idle (#1142): the front takes the
          // game back to the character choice, if it has not already.
          if (said.afk === 'out') {
            try { window.skyrimPlatform.sendMessage('thornswood-front', 'afk:out server'); } catch (e) { }
          }
          // The server is ending this session on purpose (#1157): the front
          // closes the game's connection before the kick, so the client does
          // not connect again by itself, and shows the sentence at the choice.
          if (typeof said.end === 'string' && said.end) {
            try { window.skyrimPlatform.sendMessage('thornswood-front', 'session:end', said.end); } catch (e) { }
          }
          said.t = 'line';
          fanout(said);
        }
        return;
      }

      // And from here down it is chat, which the line above already settled.
      // There was a second `if (msg.t === 'chat')` wrapped round all of this,
      // which could never be false.
      {
        if (fromServer(msg) && msg.channel === 'loot') { showLoot(msg.text); return; }
        // Hunger, thirst and tiredness: the bars show them, so the chat says
        // them only to somebody who hid the bars in Settings (#10760).
        if (fromServer(msg) && msg.channel === 'needs' && !(window.THORNSWOOD && window.THORNSWOOD.needsBars === false)) { return; }
        showHead(msg);
        var c = chat();
        if (!c) return;
        var channel = privateChannel(msg);
        c.add(fromServer(msg) ? serverParts(msg) : partsFor(msg), channel || 'plain', groupIn(channel, msg.text));
        return;
      }

      // 'pos' and 'moved' belong to voice. Ignored here on purpose rather than
      // logged: they arrive several times a second.
    };

    socket.onclose = function (ev) {
      heartbeatSummary(socket, socket.heartbeat.intent || 'close', ev);
      if (ws !== socket) return;
      ws = null;
      lost();
    };

    socket.onerror = function () {
      if (ws !== socket) return;
      try { socket.close(); } catch (e) { }
    };
  }

  /*
    A token handed over: kept unless it is the one just spent, and used at
    once when no connection is up or opening, rather than after the backoff.
  */
  function take(t) {
    t = String(t || '');
    if (!t || t === SPENT || t === TOKEN) return;
    // A join token lasts two minutes. An extra response to an earlier ask
    // must not sit beside a live connection until the next outage.
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
    TOKEN = t;
    if (timer) { clearTimeout(timer); timer = null; }
    connect();
  }

  /* The socket is gone, however it went. */
  function lost() {
    if (joined && !renaming) { lostIt = true; note('Chat lost its connection. Lines wait until it is back.'); }
    joined = false;
    peerId = 0;
    forget();
    fanout({ t: '__closed' });
    retry();
  }

  function retry() {
    if (timer) return;
    // Backs off to half a minute and stays there. Somebody who alt tabs out
    // for an hour should not come back to a thousand failed connections.
    // Somewhere in the second half of that, so a service restart does not
    // bring every page in the world back in the same instant. Where in it
    // comes from the profile id rather than from chance: no Math.random in
    // this file, which game/tests/test-dice.js holds it to because the dice are
    // the server's.
    var cap = Math.min(30000, 1000 * Math.pow(2, Math.min(tries, 5)));
    var spread = ((Math.abs(ME) % 1009) + tries * 389) % 1009 / 1009;
    var wait = Math.round(cap / 2 + spread * cap / 2);
    tries++;
    timer = setTimeout(function () { timer = null; connect(); }, wait);
  }

  /*
    LISTENING FOR THE SERVER, issue #519.

    The service pings every socket, and this browser answers without the page
    ever hearing of it, so a socket that went half open, after a sleep or a
    change of network, looked here exactly like a quiet room: the chat said
    nothing was wrong and nothing typed went anywhere. Every twenty five
    seconds this sends { t: 'ping' }, the service answers { t: 'pong' }, and
    seventy seconds with nothing at all from it is a lost server, said and
    retried like any other.
  */
  var PING_EVERY = 25000, SILENT_AFTER = 70000;
  setInterval(function () {
    if (!ws || (ws.readyState !== 0 && ws.readyState !== 1)) return;
    // The upgrade can stall before onopen (#11243). Once open, only
    // welcome ends the separate wait for admission (#6494).
    var opening = ws.readyState === 0;
    var since = opening ? ws.heartbeat.started : joined ? ws.heartbeat.heard : ws.heartbeat.opened;
    if (heartbeatNow() - since > SILENT_AFTER) {
      var dead = ws;
      heartbeatSummary(dead, opening ? 'open_timeout' : joined ? 'silent' : 'no_welcome');
      ws = null;
      dead.onopen = dead.onclose = dead.onerror = dead.onmessage = null;
      try { dead.close(); } catch (e) { }
      lost();
      return;
    }
    if (opening || !joined) return;
    try {
      sendFrame(ws, { t: 'ping' });
      // Browsers tell us when the queue accepts a ping, never when it leaves.
      ws.heartbeat.pingTx++;
      ws.heartbeat.pingQueuedAt = ws.heartbeat.written;
    } catch (e) { }
  }, PING_EVERY);

  // --------------------------------------------------------------- dice ---
  // /roll, because a shop full of haggling needs one and the front's own dice
  // pouch has been taken off the screen.
  //
  // A bare number is the number of sides. Count-d-sides is also accepted
  // for people who use tabletop notation (#6476).
  //
  //   /roll          one 20
  //   /roll 20       one 20
  //   /roll 1000     one 1000
  //   /roll 6x3      three 6s, added up
  //   /roll 3d6      three 6s, added up
  //
  // Sides: any whole number from 1 to 1000. Dice: up to 100 of them. Decimals
  // are refused rather than rounded, because a roll nobody can predict the
  // shape of is worse than no roll.
  //
  // ROLLED ON THE SERVER, NOT HERE, AND THAT IS THE WHOLE POINT OF A DIE.
  //
  // This used to roll in the page and send the RESULT as an ordinary chat
  // line: "/roll 20" went out as the words "rolls 20: 17". The comment that
  // stood here said so and called it the right trade among five friends.
  //
  // It stopped being the right trade the moment a steward settled a dispute
  // by asking somebody to roll for it. Anybody who can open a console can
  // type "rolls 20: 20" themselves, and nobody reading the room can tell the
  // two apart. A roll anybody can fake is worth less than no roll at all.
  //
  // So the spec goes to the server and the words come back from it. What is
  // left here is the same parsing, used only to refuse nonsense before it
  // travels: the answer is the server's and this cannot produce one.
  var ROLL = /^\/(roll|r)\b\s*(.*)$/i;
  var SPEC = /^(\d+)(?:\s*[x*]\s*(\d+))?$/;

  var MAX_SIDES = 1000;
  var MAX_DICE = 100;
  var DEFAULT_SIDES = 20;

  function rollOf(spec) {
    spec = String(spec || '').trim().toLowerCase().replace(/\s+/g, '');
    var notation = /^(\d+)d(\d+)$/.exec(spec);
    if (notation) spec = notation[2] + 'x' + notation[1];
    // Preserve the existing leading-d shorthand alongside count-d-sides.
    spec = spec.replace(/(^|[x*])d/g, '$1');
    if (!spec) spec = String(DEFAULT_SIDES);

    var m = SPEC.exec(spec);
    if (!m) return null;

    var sides = parseInt(m[1], 10);
    var count = m[2] ? parseInt(m[2], 10) : 1;

    if (!isFinite(sides) || sides < 1 || sides > MAX_SIDES) return null;
    if (!isFinite(count) || count < 1 || count > MAX_DICE) return null;

    /*
      The spec back in its plain form, never a result.

      Rebuilt rather than passed through, so what goes to the server is always
      "20" or "6x3" whatever somebody typed, including the d they typed on
      reflex. The server parses it again and does not trust this: this is here
      so a typo is answered in the same breath instead of a round trip later.
    */
    return count === 1 ? String(sides) : (sides + 'x' + count);
  }

  /* A queued line: its text, press for one a key sent (#2251), when it was
     said, and whether the person was told it is waiting. */
  function chatFrame(item) {
    if (item.press) return { t: 'chat', text: item.text, press: true };
    return { t: 'chat', text: item.text };
  }

  /*
    HOW LONG A WAITING LINE STAYS TRUE (#4884).

    A line held while the socket is down goes out when it is back, and the
    room and the game server read it as said that moment. Nothing said when
    it was typed, so a line held through an hour's outage went out as if it
    had just been said, and a collect, take or trade answer from a panel ran
    an hour late. Each held line now carries the time it was said, and one
    older than HELD_MS when the socket is back is not sent. Thirty seconds
    covers a reconnect from the first tries after a blip and the service
    coming back from a restart (retry, below, waits at most 30 s between
    tries); a line older than that was said to a scene that has moved on.
  */
  var HELD_MS = 30000;

  /*
    Says how many of these waiting lines were not sent, never their words
    (docs/systems/chat.md). Only the ones the person was told are waiting
    are counted to them; a quiet line the front sent by itself goes to the
    log alone, as its wait did.
  */
  function unsent(items, why) {
    var told = 0;
    for (var i = 0; i < items.length; i++) { if (items[i].told) told++; }
    if (!items.length) return 0;
    console.log('[chat] ' + items.length + ' waiting lines not sent, ' + told + ' of them told as queued: ' + why(items.length));
    if (told) note(why(told));
    return told;
  }
  function waiting(n) { return n + (n === 1 ? ' waiting line was' : ' waiting lines were'); }

  /*
    TWO ANSWERS, NOT ONE FLAG (#2732). Every line asks two things of send:
    whether somebody typed it, and whether a line held for the socket says
    "Not connected yet". Until #2732 one flag, auto, answered both: it marked
    a line as pressed (#2251) and it kept the notice quiet. A panel button
    wants the mark and the notice, because somebody pressed it and should be
    told it is waiting, so no panel could pass auto and none did, and the
    party, trade, merchant and ride buttons and the look keys went into the
    chat log as if somebody had typed them.

    So which door a line comes in by says whether it was typed, and quiet is
    asked on its own:

      typed(text)              the chat box (thornswood-bridge.js) and nothing
                               else: no press, and told when it is queued.
      say(text)                a key or a panel button: press, and told when
                               it is queued.
      say(text, { quiet: true })
                               a line the front plugin sends by itself or for
                               a key it handles (tellServer, the wait in line,
                               the join pass): press, and queued without a
                               word. Patrick, 24 September, over a tester in
                               the creation hall who had typed nothing: "it
                               says mulitple trimes he wasnt connected yet".

    A line that is not typed is pressed whatever the notice does, and only the
    chat box can send a line as typed. game/tests/test-2732-press-mark.js holds
    every caller to one of the three.
  */
  function send(text, press, notice, since) {
    // Nothing is said while a staff member watches somebody (#9307).
    if (window.thornswoodMenu && window.thornswoodMenu.isObserving && window.thornswoodMenu.isObserving()) return false;
    text = String(text == null ? '' : text).trim();
    if (!text) return false;

    var dice = ROLL.exec(text);
    if (dice) {
      var spec = rollOf(dice[2]);
      if (!spec) {
        note(/^[\dx*d]+$/i.test(dice[2].replace(/\s+/g, ''))
          ? 'Up to ' + MAX_SIDES + ' sides and ' + MAX_DICE + ' dice.' : '/roll 20, /roll 6x3 or /roll 3d6.');
        return false;
      }
      // The command, not the answer. See the note over ROLL.
      text = '/roll ' + spec;
    }
    // A line a key or a button sent says so (#2251), so the chat log does
    // not record the lock key as somebody typing /lock. Queued with the
    // flag, so a line held through an outage keeps it, and with when it was
    // said, so one held too long is not sent (HELD_MS).
    var now = Date.now();
    since = Number(since);
    var item = { text: text, press: !!press, at: since > 0 && since < now ? since : now, told: !!notice };
    if (ws && ws.readyState === 1 && joined) {
      try { sendFrame(ws, chatFrame(item)); return true; }
      catch (e) { }
    }
    if (press && text.indexOf('/request-answer-v1 ') === 0) {
      if (notice) note('The request could not be sent. Check your connection and try again.');
      return false;
    }
    // Held rather than dropped, and capped so a long outage does not grow
    // without limit.
    queue.push(item);
    // A button can tell a queued request from a refusal even when this
    // line displaces another and the queue stays at twenty (#10785).
    enqueued++;
    if (queue.length > 20) {
      queue.shift();
      // Even a quiet internal send can displace something somebody typed.
      note('Chat is not connected. The oldest waiting line was removed and this one is queued.');
    } else if (notice && press) note('Chat is not connected. That is queued.');
    showWaiting();
    return false;
  }

  window.thornswoodNet = {
    // A request answer is for a currently visible prompt. If the socket is
    // down, ask for a fresh press rather than queueing one behind the prompt.
    /* A key or a panel button. See TWO ANSWERS above send. */
    say: function (text, how) {
      return send(text, true, !(how && how.quiet === true));
    },

    /* What somebody typed in the chat box, from thornswood-bridge.js alone.
       how.since is when it was typed, for a line the chat box held while
       this file was still loading. */
    typed: function (text, how) {
      return send(text, false, true, how && how.since);
    },

    state: function () {
      return { host: HOST, port: PORT, joined: joined,
               ready: ws ? ws.readyState : -1, queued: queue.length, enqueued: enqueued,
               missedConsoleReports: missedConsoleReports, missedSessionReports: missedSessionReports };
    },

    /* P's Voice as words switches, from the P view (#7845). */
    setCaptions: setCaptions,

    /** Whoever else wants the socket, as the line at the character choice
        does. Voice gets on with board, below. */
    on: function (fn) {
      if (typeof fn === 'function') { listeners.push(fn); }
    },

    /*
      How voice gets on (#1924): on, and first everything kept for it since
      this connection joined, the whole position view and the silences
      still on. See keep.
    */
    board: function (fn) {
      if (typeof fn !== 'function') return;
      listeners.push(fn);
      if (boarded) return;
      boarded = true;
      var missed = [];
      if (heldView) { missed.push({ t: 'pos', at: heldViewAt, who: heldView }); }
      for (var h in heldHush) {
        if (Object.prototype.hasOwnProperty.call(heldHush, h)) {
          missed.push(heldHush[h]);
        }
      }
      forget();
      for (var i = 0; i < missed.length; i++) {
        try { fn(missed[i]); } catch (e) {
          try { console.log('[chat] listener threw: ' + e); } catch (e2) { }
        }
      }
    },

    /** Raw send, for message kinds this file has no opinion about. */
    post: function (obj) {
      if (!ws || ws.readyState !== 1 || !joined) { return false; }
      try { sendFrame(ws, obj); return true; } catch (e) { return false; }
    },

    /** The service's id for this connection, 0 until the welcome arrives. */
    peer: function () { return peerId; },

    /** The groups whose lines this character reads, for the box's tabs. */
    groups: groups,

    /** Milliseconds left of a staff silence on this character, or 0. */
    silenced: function () { return Math.max(0, hushUntil - Date.now()); },

    isUp: function () { return !!(ws && ws.readyState === 1 && joined); },

    /**
     * The name is only known once the character exists, so it can arrive late.
     *
     * Reconnects rather than sending a second join. The service hands out a new
     * peer id for every join and never removes the old one, so a second join on
     * a live socket leaves two entries pointing at the same connection and you
     * see every message twice. Closing first makes the service drop the old
     * entry properly, and costs one round trip nobody will notice.
     */
    setName: function (n) {
      n = String(n || '').trim();
      if (!n || n === NAME) return;
      NAME = n;
      if (ws && (ws.readyState === 0 || ws.readyState === 1)) {
        tries = 0;
        // Ours, not an outage. In creation the name lands right after the
        // race menu, and this close used to say "Chat lost the server" there.
        if (joined) renaming = true;
        ws.heartbeat.intent = 'rename';
        try { ws.close(); } catch (e) { }
      } else {
        connect();
      }
    },

    /**
     * A join token the launcher minted because this page asked for one,
     * pushed in from thornswood-front.js (#1322).
     *
     * A try waiting on it goes at once. One that arrives while the connection
     * is up is discarded; the next try asks for its own. The one last spent is not
     * taken again: the front reads the file the launcher writes and can hand
     * the same string over twice.
     */
    setToken: function (t) {
      take(t);
    },

    /**
     * Another of this person's characters, at the character choice (#1142).
     *
     * Somebody moved out of the world for being idle keeps this page and its
     * connection, which is the character they were, and waits in line as it.
     * When they pick another character the front hands the place over and
     * then calls this with that character's own join token: the connection
     * closes and opens again as that character, the way setName does, since
     * the service takes who somebody is from the token at the handshake and
     * never after. The same character again only takes the token, which goes
     * at once if a try is waiting on it (see take).
     */
    rejoinAs: function (id, t) {
      id = Number(id) || 0;
      if (!id || id === ME) { take(t); return false; }
      ME = id;
      // The private channel history belongs to the character leaving.
      lootRows = [];
      drawLoot();
      var previousChat = chat();
      if (previousChat && previousChat.clear) previousChat.clear();
      // The Voice as words switches are the character's (#7845): nothing is
      // said for the new one until its own P view comes.
      captionChoice = null;
      captionSaid = '';
      // What waits was said by the character this was. The service takes who
      // sent a line from the socket, so after the switch it would go out as
      // the new one: a line typed as one character said by another, a panel
      // press run for somebody who never pressed it (#4884). Whatever is said
      // from here on is the new character's, as the line's /joinpass and
      // /line after this call are.
      var left = queue;
      queue = [];
      unsent(left, function (n) {
        return waiting(n) + ' from the character you left, so not sent.';
      });
      showWaiting();
      hushUntil = 0;
      lostIt = false;
      // A token for the character this was is no use to the next one.
      TOKEN = '';
      t = String(t || '');
      if (t && t !== SPENT) { TOKEN = t; }
      if (ws && (ws.readyState === 0 || ws.readyState === 1)) {
        tries = 0;
        if (joined) renaming = true;
        ws.heartbeat.intent = 'character';
        try { ws.close(); } catch (e) { }
      } else {
        connect();
      }
      return true;
    }
  };

  // A P view can come before this file loads, as it can for the P panel.
  if (window.thornswoodSocialView && window.thornswoodSocialView.captions) {
    setCaptions(window.thornswoodSocialView.captions);
  }

  connect();

  try { window.skyrimPlatform.sendMessage('thornswood-front', 'chat socket to ' + url()); }
  catch (e) { }
})();
