'use strict';
/*
  Thornswood proximity voice, the part you see in the game.

  The launcher holds the voice: the microphone, a connection to everybody in
  range, and the sound (#4666, #4667). This page holds none of it. It used to
  carry a whole second voice client of its own (a microphone opened in the
  game's browser, a WebRTC connection to each person, a WebAudio panner per
  voice), run only when no launcher had the audio. Two clients on one profile
  id fought over the same place on the server, and the game's browser opening
  a capture device was what took the keyboard away in the creation hall. It
  went in #7002.

  What is left is what the game alone can show:

    the microphone at the bottom of the screen, drawn from the launcher's own
    state, which the plugin reads out of voice-status.txt and pushes in
    (setLauncherStatus);
    the speaking marks above other people's heads and the party strip's
    table, both from the positions, voice modes and staff silences the
    service sends down the chat's socket (thornswood-chat.js);
    push to talk, the voice mode and the mute list, which the plugin carries
    to the launcher through the file channel.

  Everything this file needs comes from the plugin, never from the page's own
  address, because file:// has no host to read a server out of, and never from
  the keyboard, because the game's browser does not hold focus while you play.
*/

(function () {
  if (window.thornswoodVoice) return;   // injected twice, which is harmless

  var UNITS_PER_METRE = 70;

  /*
    The three distances, named rather than numbered.

    max is where the launcher's mixer has a voice at nothing, the Quiet of
    each Range in launcher/app/VoiceSession.cs. A speaking mark is drawn only
    inside it, so a mark is somebody you can hear. test-2474-heads holds
    these to the mixer.

    colour is what the microphone at the bottom of the screen turns while you
    speak at that distance (#2474, Patrick, 12 Oct: "the one on your screen
    should change colors based on the mode you are speaking in"). They are
    the speaking mark's colours above other people's heads, MARK_COLOUR in
    thornswood-front.js written as hex (0.62,0.78,0.95 is 9e c7 f2; 0.93,
    0.68,0.22 is ed ad 38), and the ones docs/systems/voice.md gives:
    whisper pale blue, ordinary white, yell amber. So the colour you see on
    yourself is the colour everybody in range sees over you.
  */
  var MODES = {
    whisper: { max: 1.7, label: 'Whisper', colour: '#9ec7f2' },
    local:   { max: 6,   label: 'Local',   colour: '#ffffff' },
    yell:    { max: 30,  label: 'Yell',    colour: '#edad38' }
  };
  var MODE_ORDER = ['whisper', 'local', 'yell'];
  var myMode = 'local';

  function modeOf(name) { return MODES[name] || MODES.local; }

  var cfg = { profileId: 0 };
  var talking = false, wired = false;

  /*
    What the launcher says about its voice, pushed in by the plugin from the
    file the launcher writes several times a second. heard is false until
    the first word: until then there is no voice at all, because nothing in
    the game plays a sound or opens a microphone.
  */
  var launcher = { heard: false, mic: false, silent: false, peers: 0, sending: false };

  var lastWho = {};
  /*
    Who this person has muted, by profile id, handed over by the server.

    Patrick, 22 September, wanted a mute key that works while you are looking
    at somebody. Muting is THE SERVER'S TO REMEMBER and THE LAUNCHER'S TO DO:
    the list lives on the character so it survives logging out, this page
    hands it to the plugin, the plugin writes voice-muted.txt, and the
    launcher's mixer silences them. Here it hides their speaking mark.

    Deliberately not a mute the server enforces. A server side mute would be
    a mute everybody got, which is a moderation tool and a different thing
    entirely.
  */
  var muted = {};
  /* Staff silence, told to every connection and also carried on the
     position row. It is not a personal mute: the launcher sends nothing
     from a silenced person, and their mark is not drawn for anybody. */
  var hushed = {};
  var hushUntil = 0;
  function noteHush(pid, on) {
    pid = Number(pid) || 0;
    if (!pid) return;
    if (on) { hushed[pid] = true; } else { delete hushed[pid]; }
  }
  /* The silence on each row a tick named, read from table when given: a
     moved row carries only the fields that changed (#5358), so whether
     somebody is silenced is in the row as merged, not in what was sent. */
  function noteRows(who, table) {
    var from = table || who;
    for (var k in who) {
      if (!Object.prototype.hasOwnProperty.call(who, k)) continue;
      noteHush(k, !!(from[k] && from[k].hush));
    }
  }
  function selfHushed() {
    var me = lastWho[cfg.profileId];
    return !!(hushed[cfg.profileId] || (me && me.hush));
  }
  /*
    Whether my voice is going out (#4773). The launcher's word is that it is
    sending, which already leaves out a silence (VoiceSession.MicLive). The
    key held here counts as well, so the indicator lights the moment the key
    goes down instead of a status line later, and the silence is checked on
    that half too.
  */
  function voiceOut() {
    if (selfHushed()) return false;
    return !!(launcher.mic && (launcher.sending || talking));
  }

  /** The chat's socket, or null until that file has run. */
  function net() {
    var n = window.thornswoodNet;
    return (n && typeof n.post === 'function') ? n : null;
  }

  function post(obj) {
    var n = net();
    return n ? n.post(obj) : false;
  }

  /*
    This person's range, told to the service on the chat's socket, which holds
    it on that connection and on every other of the same profile. It is the
    launcher's range, which this page keeps in step with (setLauncherStatus).
    A new chat connection joins at local and would set the whole profile back
    to it, so it is said again on every welcome (#4376).
  */
  function sayMode() {
    return post({ t: 'vmode', mode: myMode });
  }

  // ------------------------------------------------------------- reporting --
  var lastReport = '';
  /* One report is one line, in the plugin's log and in the console. Names
     and errors in it come from the network, so a line break one carries is
     taken out, and nothing from outside can start a line that reads as
     this page's own (#6006). */
  function report(stage, detail) {
    var line = String(stage + ' | ' + detail).replace(/\r/g, '').replace(/\n/g, '');
    if (line === lastReport) return;
    lastReport = line;
    try { window.skyrimPlatform.sendMessage('thornswood-voice', line); } catch (e) { }
    try { console.log('[voice] ' + line); } catch (e) { }
  }

  // --------------------------------------------------------------- overlay --
  // The microphone at the bottom of the screen answers one question: am I
  // being heard right now, and how far does it carry. It is a microphone with
  // the cradle arc around it and one word under it, because that reads at a
  // glance in peripheral vision while you are looking at somebody's face.
  //
  // It takes no pointer events. Nothing in the game's browser can be clicked
  // without taking the mouse away from the game.
  var micBox = null;
  function micOverlay() {
    if (micBox) return micBox;
    try {
      var css = document.createElement('style');
      css.textContent = [
        // The approved HUD drawing's place and sizes, drawn at 1280 by 720.
        // Beneath our panels (2147483000 and up), with the look prompt (#1739):
        // it was over them, so it was drawn on top of an open menu.
        '#thornswood-mic{--p:min(calc(100vw / 1280),calc(100vh / 720));',
        'position:fixed;left:50%;top:calc(100vh - 80 * var(--p));transform:translateX(-50%);',
        'z-index:2147482900;pointer-events:none;display:flex;flex-direction:column;',
        'align-items:center;gap:calc(2 * var(--p));font:600 max(12px,calc(12 * var(--p)))/1 "Segoe UI",system-ui,sans-serif;',
        'letter-spacing:.14em;text-transform:uppercase;transition:opacity .18s ease}',
        '#thornswood-mic .tw-word{text-shadow:0 1px 3px rgba(0,0,0,.95)}',
        '#thornswood-mic svg{display:block;width:calc(13 * var(--p));height:calc(17 * var(--p));filter:drop-shadow(0 1px 3px rgba(0,0,0,.95))}',
        // Only while a voice is actually going out. A resting indicator that
        // pulses is an indicator you stop seeing.
        '#thornswood-mic.tw-live svg{animation:twPulse 1.15s ease-in-out infinite}',
        '@keyframes twPulse{0%,100%{opacity:1}50%{opacity:.58}}'
      ].join('');
      document.head.appendChild(css);

      micBox = document.createElement('div');
      micBox.id = 'thornswood-mic';
      document.body.appendChild(micBox);
    } catch (e) { micBox = null; }
    return micBox;
  }

  /*
   * The microphone, drawn rather than loaded.
   *
   * There is no network here and no file the page may reach for, so an icon
   * font or an image would be a blank square. It is four shapes: the capsule,
   * the cradle arc that wraps its left, top and right, the stem, and the foot.
   */
  function micSvg(colour) {
    return '<svg width="19" height="25" viewBox="0 0 19 25" fill="none" ' +
           'stroke="' + colour + '" stroke-width="1.9" ' +
           'stroke-linecap="round" stroke-linejoin="round">' +
           '<rect x="6.4" y="1.6" width="6.2" height="11.4" rx="3.1" ' +
             'fill="' + colour + '" stroke="none"/>' +
           '<path d="M2.4 10.6 a7.1 7.1 0 0 0 14.2 0"/>' +
           '<path d="M9.5 17.7 V21.4"/>' +
           '<path d="M5.9 21.4 H13.1"/>' +
           '</svg>';
  }

  function drawMic() {
    var b = micOverlay();
    if (!b) return;

    var live = voiceOut();
    // The microphone is the launcher's, so whether there is one to speak
    // into is the launcher's word.
    var usable = !!launcher.mic;
    /*
      MIC SILENT (#6470). The launcher has held the microphone open with
      push to talk down for five seconds and got nothing but digital
      silence, so what goes out is silence. On 19 Nov the lit capsule was
      the only thing either side had to go on, and it was lit.
    */
    var silent = usable && !!launcher.silent;
    // Silenced is its own state (#4773): the microphone itself tells a
    // silenced person their voice is not going out. Nothing is sent, so
    // whether the microphone hears anything does not matter then.
    var silenced = usable && selfHushed();
    if (silenced) { silent = false; }

    var colour = silenced ? '#c0504d'           // staff have silenced you
               : silent ? '#d0703c'             // open, but nothing in it
               : live ? modeOf(myMode).colour   // going out, at this distance
               : usable ? '#cdc6b8'        // ready, nothing being sent
               : '#8d857a';                // cannot speak at all
    /*
      NO VOICE until the launcher has said anything: nothing in the game
      plays a voice or opens a microphone, so before its first word there is
      no voice, not a voice you can only listen to. LISTENING ONLY is the
      launcher saying it plays the room but has no microphone.
    */
    var remaining = hushUntil > Date.now() ? Math.ceil((hushUntil - Date.now()) / 1000) : 0;
    var clock = remaining ? ' ' + Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0') : '';
    var word = silenced ? 'SILENCED' + clock
             : silent ? 'MIC SILENT'
             : usable ? modeOf(myMode).label.toUpperCase()
             : launcher.heard ? 'LISTENING ONLY' : 'NO VOICE';

    /*
      ONLY WHAT CHANGED IS WRITTEN (#963). This comes here on every
      position tick and every launcher status, and the microphone reads the
      same for minutes at a time. Rewriting the svg each pass rebuilt it and
      repainted the game's browser layer for nothing.
    */
    var cls = live ? 'tw-live' : '';
    // Written as the browser reads them back, so the comparison holds.
    var op = live ? '1' : (usable ? '0.72' : '0.5');
    var html = micSvg(colour) +
               '<span class="tw-word" style="color:' + colour + '">' +
               word + '</span>';
    if (b.className !== cls) { b.className = cls; }
    if (b.style.opacity !== op) { b.style.opacity = op; }
    if (b.__twHtml !== html) { b.__twHtml = html; b.innerHTML = html; }
  }

  // ---------------------------------------------------------- the server ----
  // Nothing is opened here. thornswood-chat.js holds the one socket, which
  // joins as carrying no voice; this listens on it and posts through it. Both
  // files are fetched by the front in the same pass and neither can rely on
  // running first, so this waits rather than assuming.
  var waiting = null;
  function connect() {
    if (wired) { return; }
    var n = net();
    if (!n) {
      /*
        AND IT GIVES UP EVENTUALLY.

        This waits for thornswood-chat.js to load, because the marks ride on
        that page's socket. It normally takes a second. If that file never
        loads at all, two minutes is far longer than the page has ever taken
        and short enough that the log says so.
      */
      if (!waiting) {
        var waitedFrom = Date.now();
        waiting = setInterval(function () {
          if (net()) { clearInterval(waiting); waiting = null; connect(); return; }
          if (Date.now() - waitedFrom > 120000) {
            clearInterval(waiting); waiting = null;
            report('server', 'the chat page never loaded, so there is no socket to read positions from. ' +
                             'No speaking marks for this session.');
          }
        }, 500);
        report('server', 'waiting for the chat socket');
      }
      return;
    }
    wired = true;
    report('server', 'reading positions on the chat socket');

    // Said here for a connection already in, and again on every welcome,
    // which is the service saying a new connection is in (#4376).
    sayMode();

    /*
      The positions, the modes on them and the staff silences that come down
      this socket are what the speaking marks and the party strip are drawn
      from (#1959). Nothing else on it is this page's.
    */
    var onNet = function (m) {
      if (!m || !m.t) { return; }
      if (m.t === 'welcome') { sayMode(); return; }
      // The whole view on the first tick after a join, then only what moved
      // and who left it (issue #482; the note over the tick in
      // voice/voice-server.js). The party strip reads the same table. When
      // this page got on after that first tick, board hands over the view
      // the chat kept for it, with every move since (#1924).
      if (m.t === 'hush') {
        noteHush(m.profileId, m.on);
        if (Number(m.profileId) === Number(cfg.profileId)) {
          if (!m.on) hushUntil = 0;
          else if (Number.isFinite(m.remainingMs)) hushUntil = Date.now() + Math.max(0, m.remainingMs);
        }
        publishSpeaking(); publishMarks(); drawMic(); return;
      }
      if (m.t === 'pos') { lastWho = m.who || {}; noteRows(lastWho); publishSpeaking(); publishMarks(); drawMic(); return; }
      if (m.t === 'moved') { applyMoved(lastWho, m); noteRows(m.who || {}, lastWho); publishSpeaking(); publishMarks(); drawMic(); return; }
    };
    n.board(onNet);
  }

  // ---------------------------------------------------------- placement -----
  /* A 'moved' tick on top of the table the last 'pos' gave: each row is
     merged into the one held, since a row already held comes with only the
     fields that changed (#5358; a row new to this person comes whole), and
     the ids in gone are nobody this person can hear any more. A copy is
     made, never the held row changed in place, since the chat's kept view
     may hold the same object.
     The table is keyed by profile id (viewsOf in voice/voice-server.js), so
     each key is read as that number and a key that is not one names nobody.
     The copy has no prototype, so a field the message names __proto__ is
     only a field on it. A name from the message is never written onto the
     table (#6006). */
  function applyMoved(table, m) {
    var who = m.who || {};
    for (var k in who) {
      if (!Object.prototype.hasOwnProperty.call(who, k)) { continue; }
      var id = Number(k);
      if (!id) { continue; }
      table[id] = Object.assign(Object.create(null), table[id], who[k]);
    }
    var gone = m.gone || [];
    for (var i = 0; i < gone.length; i++) { delete table[Number(gone[i])]; }
  }

  /*
    The speaking mark. Not words: a mark above the head while the
    microphone is open, only inside that person's own distance, and
    never on your own head. A voice mute hides it. Hiding a name does
    not, and neither does turning their text off, so neither is read
    here. Staff silence arrives as the microphone being closed.
  */
  /*
    Speaking, for this person's own character (#9078). While the voice
    server has them talking (the row the marks above are drawn from, on
    every other screen) and their own key or lock is still down, their
    character plays a talking idle. thornswood-emotes.js plays it on this
    person's own character, so the engine carries it to everybody who can
    see them, the way it carries a wave, and it is that plugin that leaves
    it off while anything that matters more is playing. A staff silence
    is not talking, and neither is a key held with no voice connected,
    since then the server's row never says talk.
  */
  var speakingSaid = null;
  function publishSpeaking() {
    var me = lastWho[cfg.profileId];
    var on = !!(talking && me && me.talk && !selfHushed());
    if (on === speakingSaid) return;
    speakingSaid = on;
    try { window.skyrimPlatform.sendMessage('thornswood-talking', on ? '1' : '0'); } catch (e) { /* no game around the page (a browser test): nobody to tell */ }
  }

  var markSig = '';
  function publishMarks() {
    var me = lastWho[cfg.profileId];
    var list = [];
    if (me && me.pos) {
      for (var k in lastWho) {
        if (!Object.prototype.hasOwnProperty.call(lastWho, k)) continue;
        var row = lastWho[k];
        if (!row || !row.talk || row.hush || !row.actor || !row.pos) continue;
        if (Number(k) === Number(cfg.profileId)) continue;
        if (muted[k] || hushed[k]) continue;
        if (String(row.cell) !== String(me.cell)) continue;
        var dx = (Number(row.pos[0]) - Number(me.pos[0])) / UNITS_PER_METRE;
        var dy = (Number(row.pos[1]) - Number(me.pos[1])) / UNITS_PER_METRE;
        var dz = (Number(row.pos[2]) - Number(me.pos[2])) / UNITS_PER_METRE;
        var metres = Math.sqrt(dx * dx + dy * dy + dz * dz);
        var mode = MODES[row.mode] ? row.mode : 'local';
        if (!isFinite(metres) || metres >= MODES[mode].max) continue;
        list.push({ a: Number(row.actor), m: mode });
      }
    }
    list.sort(function (p, q) { return p.a - q.a; });
    var sig = JSON.stringify(list);
    if (sig === markSig) return;
    markSig = sig;
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'marks:' + sig); } catch (e) { }
  }

  // ------------------------------------------------------------- the api ----
  // Drawn once as soon as this file runs, rather than waiting for the first
  // thing that happens to call drawMic(). An indicator that appears only once
  // voice is working cannot tell you that voice is not working.
  try { drawMic(); } catch (e) { }

  window.thornswoodVoice = {
    configure: function (o) {
      o = o || {};
      if (o.profileId != null) {
        var nextProfile = Number(o.profileId) || 0;
        if (cfg.profileId !== nextProfile) hushUntil = 0;
        cfg.profileId = nextProfile;
      }
      report('config', 'profile ' + cfg.profileId);
      publishSpeaking();
      publishMarks();
      drawMic();
      connect();
    },

    /*
      The key, held or let go. The plugin has already written it into the
      file the launcher reads, which is what opens the microphone; this is
      only the indicator lighting before the launcher's next status line.
    */
    setTalking: function (v) {
      v = !!v;
      if (v === talking) return;
      talking = v;
      publishSpeaking();
      drawMic();
    },

    /**
     * The launcher's own state, pushed in by the plugin, which reads it off a
     * file the launcher writes several times a second: microphone ready, how
     * many peers, whether it is sending, the range mode, and whether what it
     * hears is nothing but silence.
     */
    setLauncherStatus: function (micOk, peers, sending, mode, silent) {
      if (!launcher.heard) { report('server', 'the launcher is reporting its voice'); }
      launcher.heard = true;
      launcher.mic = !!micOk;
      launcher.silent = !!silent;
      launcher.peers = Number(peers) || 0;
      launcher.sending = !!sending;
      var m = String(mode || '').toLowerCase();
      if (MODES[m] && m !== myMode) { myMode = m; }
      drawMic();
    },

    /**
     * Whisper, local or yell, from the mode key. The plugin has already
     * written it into the launcher's file; this redraws the indicator and
     * tells the service, which puts it on this profile's position rows.
     */
    setMode: function (name) {
      var next = MODES[String(name || '').toLowerCase()] ? String(name).toLowerCase() : null;
      if (!next || next === myMode) { return myMode; }
      myMode = next;
      sayMode();
      report('mode', myMode);
      drawMic();
      return myMode;
    },

    /** Step to the next mode along, for a single key that cycles. */
    nextMode: function () {
      var at = MODE_ORDER.indexOf(myMode);
      return window.thornswoodVoice.setMode(MODE_ORDER[(at + 1) % MODE_ORDER.length]);
    },

    mode: function () { return myMode; },

    /*
      The mute list, from the server, handed on to the launcher through the
      plugin, which writes the ids into voice-muted.txt. The launcher's mixer
      is what silences them (entry 151); here the list hides their mark.

      setMuted(123, true) mutes one person and setMuted(123, false) unmutes
      them. The server sends the whole list.
    */
    setMuted: function (list, on) {
      if (typeof list === 'number' || typeof list === 'string') {
        if (on) { muted[list] = true; } else { delete muted[list]; }
      } else {
        muted = (list && typeof list === 'object') ? list : {};
      }
      var ids = [];
      for (var k in muted) {
        if (Object.prototype.hasOwnProperty.call(muted, k) && muted[k] && Number(k) > 0) { ids.push(k); }
      }
      try { window.skyrimPlatform.sendMessage('thornswood-voice-muted', ids.join(' ')); } catch (e) { }
      try { publishMarks(); } catch (e) { }
      return true;
    },
    isMuted: function (profileId) { return !!muted[profileId]; },

    /*
      Where everybody is, for whoever else on this page needs it.

      The position feed arrives here five times a second, and it is the
      freshest picture of the world any page has. The party strip in
      thornswood-party.js draws off it rather than off the server's own
      party push, which is on a tick and a half: the same facts, fifteen
      times more often, for nothing.

      Handed back as it stands rather than copied. It is replaced whole on
      every feed message, so a caller holding the old one is holding a
      snapshot, which is what a drawing pass wants anyway.
    */
    who: function () { return lastWho; },
    state: function () {
      return {
        launcher: launcher.heard, mic: launcher.mic, peers: launcher.peers,
        socket: net() && net().isUp() ? 'up' : 'down',
        talking: talking, mode: myMode
      };
    }
  };

  /*
    Said to the plugin once this page is here to be told anything. The plugin
    answers with who this is and the launcher's latest state, so a page that
    loads after the plugin's first word is not left waiting for a change that
    may not come.
  */
  try { window.skyrimPlatform.sendMessage('thornswood-voice-ready', ''); } catch (e) { }
  report('loaded', 'waiting for the plugin to say who we are');
})();
