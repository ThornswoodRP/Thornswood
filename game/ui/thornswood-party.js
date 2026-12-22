'use strict';
/*
  Friends, who is online and the party: People on the Esc menu.

  Patrick, 22 September: "Friend/Party System & Journals - P for the Party
  menu. This menu would allow people to see who their friends are, if they are
  online, invite them to a party, see their name tag colour, see them on the
  map and compass, and get an experience boost for playing together."

  WHAT IS HERE AND WHAT IS NOT, said plainly rather than left to be discovered.
  Friends, who is online, inviting, the party, and the experience bonus are all
  here and all real. THE MAP AND THE COMPASS ARE NOT, and they are the one part
  of that list this server cannot do from a browser overlay: a compass marker
  is a Papyrus quest alias or a MapMarker reference, both of which live in the
  game rather than in a page, and putting a live marker on another person needs
  a plugin change that is worth doing on its own rather than half doing here.
  The panel says so where somebody would look for it, instead of quietly
  leaving it out.

  THE CONTRACT with thornswood-front.js, the same shape thornswood-skills.js
  uses and for the same reasons:

    window.thornswoodParty = {
      open, close, toggle, isOpen, setData, requests, answer, find, choices, choose, view, members, setMembers }
    page -> plugin  'party:ready' | 'party:opened' | 'party:closed'
    choices()       { names, share, see }: whether names over people and voice as words show
    choose(which, on)  changes one of the three

  Everything this panel DOES it does by sending the server the lines its
  commands were, through window.thornswoodNet.say: /friend, /trade, /party,
  /mute, /hidename, /captions, /yes, /no. There is no second protocol, and the panel
  cannot do anything those lines could not. Nobody is told to type them
  (#1628): this panel, the look prompt and the trade window are the way in.
*/
(function () {
  if (window.thornswoodParty) { return; }

  var ID = 'ts-party';
  var data = null;
  var shown = false, escHost = null, escSection = 'party', onlineSort = 'name';
  var root = null;
  var askEl = null;
  var shownRequest = '', askHtml = '';
  var receivedAt = 0, requestTick = null;
  var requestAnswers = Object.create(null);
  var acceptKey = '', refuseKey = '';
  var destructiveArm = null, destructiveTimer = 0, destructiveHeld = '';

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'party:' + what); }
    catch (e) { }
  }

  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) {
        return window.thornswoodNet.say(line) !== false;
      }
    } catch (e) { }
    return false;
  }

  /*
    THE LOOK IS THE K PANEL'S, as the journal's is. Patrick, 23 September,
    about the journal: "the journal menu works but is ugly asf and doesn't
    match the theme we use with our other menus". This panel was drawn from
    the same old template the journal had been: system-ui sans serif, a
    rounded 12px panel and 7px buttons, flat grey #1b1f26 and #212630 and a
    brass #d9ab52, which is the To Do List web page's palette and not the
    game's. Every colour below is one thornswood-skills.js already uses, and
    the rest follows it as thornswood-journal.js does: the Palatino stack
    (fonts on the machine, never one off the network, because this is the
    game's own browser), parchment text, gold hairlines, square corners, the
    dark vignette behind the panel, uppercase gold buttons with one gold
    primary, and gold scrollbars. tools/test-party-trade-theme.js fails on a
    colour here that the K panel does not use.

    Kept inline rather than shared: a file that every panel depends on is
    one more thing that can fail to load, and these are small. So the
    journal, this panel and the trade window each carry a copy of the K
    panel's values, and that harness is what keeps the copies the same.

    Only the look changed. The grid, the sizes, the ids and classes the
    script reads and every line it sends are as they were. The buttons keep
    the font size and padding they had and carry the line height the old
    type gave them, so each is the height it was, 29px, whichever font of
    the stack the machine has; uppercase and spaced, each is wider than it
    was (measured in Edge at 1920 by 1080 under the front's reset,
    24 September).

    No :hover, for the reason the K panel has none (see the head of
    thornswood-skills.js). The front's own stylesheet, in this same document,
    sets margin, padding, border and background to nothing on every element,
    so each rule sets what it needs.

    The strip under the compass, further down, is not this panel and keeps
    its own look: it is drawn over the world rather than on a panel, and its
    green and gold are what the note on this panel says they mean.
  */
  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483000;display:none;',
    '  background:radial-gradient(ellipse at center,rgba(0,0,0,.50) 0%,rgba(0,0,0,.72) 100%);',
    '  font-family:"Palatino Linotype",Palatino,Georgia,serif;color:var(--text,#d9cfb4)}',
    '#' + ID + '.on{display:grid;place-items:center}',
    '#' + ID + ' .panel{width:880px;max-width:calc(100vw - 48px);height:620px;',
    '  max-height:calc(100vh - 48px);display:grid;grid-template-rows:auto 1fr auto;',
    '  background:rgba(11,10,8,.94);border:1px solid var(--edge,rgba(198,170,109,.42));',
    '  outline:1px solid var(--line,rgba(198,170,109,.14));outline-offset:4px;',
    '  box-shadow:0 24px 80px rgba(0,0,0,.7);overflow:hidden}',
    '#' + ID + ' h2{margin:0;padding:18px 24px 14px;font-size:26px;font-weight:normal;line-height:1.1;',
    '  color:var(--bright,#f6e9c8);border-bottom:1px solid var(--line,rgba(198,170,109,.22));display:flex;align-items:baseline;gap:14px}',
    '#' + ID + ' h2 .sub{font-size:14px;color:var(--dim,rgba(217,207,180,.7));font-style:italic}',
    '#' + ID + ' .body{overflow:auto;padding:16px 24px;display:grid;grid-template-columns:minmax(0,1fr);gap:18px;',
    '  align-content:start;font-size:16px}',
    '#' + ID + ' .foot{padding:12px 24px;border-top:1px solid var(--line,rgba(198,170,109,.22));',
    '  display:flex;gap:10px;align-items:center;font-size:13.5px;font-style:italic;color:var(--dim,rgba(217,207,180,.7))}',
    '#' + ID + ' h3{margin:0 0 8px;padding-bottom:6px;font-size:12px;letter-spacing:.24em;text-transform:uppercase;',
    '  color:var(--acc,rgba(198,170,109,.85));font-weight:normal;border-bottom:1px solid var(--line,rgba(198,170,109,.22))}',
    '#' + ID + ' .row{display:flex;align-items:center;gap:10px;padding:10px 12px;flex-wrap:wrap;',
    '  border:1px solid var(--line,rgba(198,170,109,.30));background:var(--panel,rgba(0,0,0,.20));margin-bottom:8px}',
    '#' + ID + ' .row .nm{flex:1;min-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:17px}',
    '#' + ID + ' .tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end;flex:1 1 220px;min-width:0}',
    '#' + ID + ' .kicker{display:block;font-size:12px;letter-spacing:.24em;text-transform:uppercase;',
    '  color:var(--acc,rgba(198,170,109,.85));margin-bottom:4px}',
    // online or not, drawn as the K panel draws a pip: a square with a gold
    // hairline, lit green (the K panel's colour for what is yours) when on
    '#' + ID + ' .dot{width:9px;height:9px;border:1px solid var(--edge,rgba(198,170,109,.55));background:var(--panel,rgba(0,0,0,.2));flex:none}',
    '#' + ID + ' .dot.on{background:var(--ok,#7fb877);border-color:var(--ok,#9fcf92)}',
    '#' + ID + ' button{font-family:inherit;font-style:normal;font-weight:normal;cursor:pointer;',
    '  border:1px solid var(--edge,rgba(198,170,109,.55));background:var(--panel,rgba(0,0,0,.25));color:var(--acc,#e9d19b);',
    '  padding:6px 12px;font-size:15px;line-height:20px;letter-spacing:.14em;text-transform:uppercase;white-space:nowrap}',
    '#' + ID + ' button[data-confirm]{max-width:100%;white-space:normal;overflow-wrap:anywhere}',
    '#' + ID + ' button.go{background:var(--acc,#c6aa6d);border-color:var(--acc,#e9d19b);color:var(--acc-ink,#1b1205)}',
    '#' + ID + ' .none{color:var(--dim,rgba(217,207,180,.7));font-style:italic;padding:6px 2px}',
    '#' + ID + ' .ask{border:1px solid var(--acc,#e9d19b);background:var(--accsoft,rgba(201,162,75,.16));',
    '  padding:14px 16px;display:flex;gap:12px;align-items:center}',
    '#ts-ask{position:fixed;left:50%;top:12%;transform:translateX(-50%);z-index:2147483200;',
    '  pointer-events:none;font-family:"Palatino Linotype",Palatino,Georgia,serif;color:var(--text,#d9cfb4)}',
    '#ts-ask .card{pointer-events:auto;min-width:420px;max-width:calc(100vw - 48px);',
    '  background:rgba(11,10,8,.94);border:1px solid var(--edge,rgba(198,170,109,.42));',
    '  outline:1px solid var(--line,rgba(198,170,109,.14));outline-offset:4px;',
    '  box-shadow:0 24px 80px rgba(0,0,0,.7);padding:22px 26px;display:flex;gap:16px;align-items:center}',
    '#ts-ask .who{flex:1;font-size:20px;line-height:1.35;color:#f6e9c8}',
    '#ts-ask .kicker{display:block;font-size:12px;letter-spacing:.24em;text-transform:uppercase;',
    '  color:var(--acc,rgba(198,170,109,.85));margin-bottom:6px}',
    '#ts-ask button{font-family:inherit;font-style:normal;font-weight:normal;cursor:pointer;',
    '  border:1px solid var(--edge,rgba(198,170,109,.55));background:var(--panel,rgba(0,0,0,.25));color:var(--acc,#e9d19b);',
    '  padding:8px 18px;font-size:16px;line-height:22px;letter-spacing:.14em;text-transform:uppercase}',
    '#ts-ask kbd{display:block;font-family:inherit;font-size:12px;line-height:1.3;letter-spacing:normal;text-transform:none;margin-top:4px}',
    '#ts-ask button.go{background:#c6aa6d;border-color:#e9d19b;color:#1b1205}',
    '#ts-ask .request-clock,#' + ID + ' .request-clock{display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12px;color:#d9cfb4}',
    '#ts-ask progress,#' + ID + ' progress{width:100%;height:5px;accent-color:#c6aa6d}',
    '#' + ID + ' .ask .who{flex:1}',
    '#' + ID + ' .ask b{font-weight:normal;font-size:16.5px;color:var(--bright,#f6e9c8)}',
    '#' + ID + ' .note{color:var(--dim,rgba(217,207,180,.7));font-size:12.5px;line-height:1.5}',
    '#' + ID + ' .tag{font-size:12px;letter-spacing:.2em;text-transform:uppercase;white-space:nowrap;',
    '  border:1px solid var(--line,rgba(198,170,109,.30));padding:1px 6px;color:var(--dim,rgba(217,207,180,.7))}',
    '#' + ID + ' .tag.p{border-color:var(--ok,rgba(160,205,150,.85));color:var(--ok,#9fcf92)}',
    '#' + ID + ' .tag.m{border-color:var(--bad,#d9a27a);color:var(--bad,#d9a27a)}',
    // The K panel's scrollbars, the same rules scoped to this panel, so it
    // has them whether or not the K panel's page loaded first.
    '#' + ID + ' ::-webkit-scrollbar{width:10px;height:10px}',
    '#' + ID + ' ::-webkit-scrollbar-track{background:var(--panel,rgba(0,0,0,.25))}',
    '#' + ID + ' ::-webkit-scrollbar-thumb{background:var(--line,rgba(198,170,109,.35));border:2px solid transparent;',
    '  background-clip:padding-box;border-radius:6px}',
    '#' + ID + ' ::-webkit-scrollbar-thumb:active{background:var(--edge,rgba(233,209,155,.55));background-clip:padding-box}',
    '#' + ID + ' ::-webkit-scrollbar-corner{background:transparent}'
  ].join('\n');

  /*
    ------------------------------------------------------ THE PARTY STRIP

    Patrick asked to "see them on the map and compass". The map is the
    plugin's: one MapMarker per member, moved to wherever the server says they
    are. The COMPASS is this, and it is deliberately not Skyrim's.

    WHY NOT SKYRIM'S. That compass draws quest targets and map markers and
    nothing a plugin can add an arrow to. Putting a party on it properly needs
    a quest with one alias per member inside an esp, which is a Creation Kit
    change, a plugin rebuild and a new master for everybody. This is a strip of
    our own, under the game's compass, saying the same thing.

    AND IT IS FRESHER THAN THE SERVER'S OWN PARTY PUSH. Voice already receives
    everybody's position five times a second, because proximity voice needs it,
    and thornswood-voice.js hands that table out through who(). The server's
    party list is on a tick and a half. So membership comes from the server,
    where it belongs, and the POSITIONS come from the voice feed, which is
    fifteen times more often and costs nothing new.

    THE MATHS IS THE SAME AS THE VOICE PANNER'S and is written out there at
    length: Skyrim's facing is degrees clockwise from north, north is +Y, so
    forward is (sin, cos) and right is (cos, -sin). Getting it wrong only
    shows up once somebody turns away from north, which is why both places say
    so.
  */
  var where = [];            // the server's party list: who, and their form id
  var members = {};          // your party by profile, yourself too: { w: the place, h: health in percent }
  var stripEl = null;
  var stripTimer = null;

  // The window's look (#531): its Palatino, its parchment text, and for the
  // second line its faded parchment. It was Georgia and the To Do List web
  // page's greys, left behind when the windows were restyled on 24 Sep.
  var STRIP_MUTED = 'rgba(217,207,180,.7)';
  var STRIP_CSS =
    'position:fixed;left:50%;top:76px;transform:translateX(-50%);' +
    'z-index:2147483400;pointer-events:none;' +
    'font-family:"Palatino Linotype",Palatino,Georgia,serif;' +
    'font-size:15px;letter-spacing:.03em;color:var(--text,#d9cfb4);' +
    'text-shadow:0 2px 4px rgba(0,0,0,.95);white-space:nowrap;display:none';

  function esc2(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /*
    One member, as an arrow and a distance.

    The arrow is a character rather than a drawing: eight of them cover the
    compass rose closely enough to point at somebody, they need no file and no
    svg, and they are legible at this size on every machine.
  */
  var ARROWS = ['↑', '↗', '→', '↘',
                '↓', '↙', '←', '↖'];

  function arrowFor(bearing) {
    var at = Math.round(((bearing % 360) + 360) % 360 / 45) % 8;
    return ARROWS[at];
  }

  function drawStrip() {
    if (!stripEl) { return; }
    if (!where.length) { stripEl.style.display = 'none'; return; }

    var who = null;
    try {
      if (window.thornswoodVoice && window.thornswoodVoice.who) {
        who = window.thornswoodVoice.who();
      }
    } catch (e) { who = null; }

    var mine = null;
    var byProfile = who || {};
    try {
      if (data && data.me && byProfile[data.me]) { mine = byProfile[data.me]; }
    } catch (e) { mine = null; }

    var bits = [];
    for (var i = 0; i < where.length; i++) {
      var row = where[i];
      var name = esc2(row.n || 'somebody');

      // The authenticated party row and position feed share the profile ID.
      // Names are display strings and multiple members may be Stranger.
      // An old server's row can still provide its own marker position.
      var them = byProfile[row.id] || { pos: row.p, cell: row.c };

      if (!them || !them.pos || !mine || !mine.pos) {
        bits.push('<span style="margin:0 14px;color:' + STRIP_MUTED + '">' + name + '</span>');
        continue;
      }

      /*
        ANOTHER PLACE HAS NO DISTANCE (#9542). A position is only a position
        inside its own cell or worldspace: every interior has its own
        coordinates, which have nothing to do with Tamriel's or with the next
        room's. In Ysgramor's Tomb the tester was inside and Alva was still
        on the far side of the door, and the strip took one place's numbers
        from the other's and said 2 km. Somebody in another place is named,
        in the gold, as somewhere else, with no arrow and no distance.
      */
      if (String(them.cell) !== String(mine.cell)) {
        bits.push('<span style="margin:0 14px;color:#e9d19b">' + name +
          ' <span style="color:' + STRIP_MUTED + ';font-size:13px">elsewhere</span></span>');
        continue;
      }

      var dx = them.pos[0] - mine.pos[0];
      var dy = them.pos[1] - mine.pos[1];
      var dz = them.pos[2] - mine.pos[2];
      var metres = Math.sqrt(dx * dx + dy * dy + dz * dz) / UNITS_PER_METRE;

      // Their bearing from you, in degrees clockwise from north, minus the way
      // you are facing. Skyrim's north is +Y.
      var toThem = Math.atan2(dx, dy) * 180 / Math.PI;
      var facing = Number(mine.angleZ) || 0;
      var rel = toThem - facing;

      var far = metres >= 1000;
      var reads = far ? (Math.round(metres / 100) / 10) + ' km'
                      : Math.round(metres) + ' m';
      bits.push(
        '<span style="margin:0 14px;color:var(--ok,#9fcf92)">' +
        '<span style="font-size:18px">' + arrowFor(rel) + '</span> ' +
        name + ' <span style="color:' + STRIP_MUTED + ';font-size:13px">' + reads + ', same room</span>' +
        '</span>');
    }

    /*
      ONLY WHEN IT READS DIFFERENTLY (#963). This runs five times a second for
      as long as somebody is in a party, and nobody standing still changes a
      letter of it; every innerHTML write was a rebuilt node tree and a repaint
      of the game's browser layer over the frame, for the same words.
    */
    var html = bits.join('');
    if (html !== stripHtml) { stripHtml = html; stripEl.innerHTML = html; }
    if (stripEl.style.display !== '') { stripEl.style.display = ''; }
  }
  var stripHtml = null;

  var UNITS_PER_METRE = 70;   // the same seventy the voice page uses

  function ensureStrip() {
    if (stripEl) { return; }
    stripEl = document.createElement('div');
    stripEl.id = 'ts-party-strip';
    stripEl.style.cssText = STRIP_CSS;
    document.body.appendChild(stripEl);
    /*
      Five a second, which is the rate the positions arrive at. Stopped
      entirely when there is no party, so somebody playing alone pays nothing
      at all for this.
    */
    stripTimer = setInterval(function () {
      updateSpeaking();
      try { if (where.length) { drawStrip(); } } catch (e) { }
    }, 200);
  }


  function build() {
    if (root) { return root; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    root = document.createElement('div');
    root.id = ID;
    root.innerHTML =
      '<div class="panel">' +
      '<h2>Friends and party<span class="sub" id="' + ID + '-sub"></span></h2>' +
      '<div class="body" id="' + ID + '-body"></div>' +
      '<div class="foot"><span id="' + ID + '-foot"></span>' +
      '<span style="flex:1"></span>' +
      '<button id="' + ID + '-help">Help</button>' +
      '<button id="' + ID + '-settings">Settings</button>' +
      '<button id="' + ID + '-close">Close</button></div>' +
      '</div>';
    document.body.appendChild(root);
    root.addEventListener('input', resetDestructive);
    root.addEventListener('click', function (ev) {
      if (destructiveArm && ev.target !== destructiveArm.button) resetDestructive();
    }, true);
    root.addEventListener('keydown', function (ev) {
      if (!shown || (ev.key !== 'Enter' && ev.key !== ' ')) return;
      var button = ev.target;
      if (destructiveHeld) { ev.preventDefault(); ev.stopPropagation(); return; }
      if (!button || button.tagName !== 'BUTTON' ||
          ['disband', 'kick', 'drop'].indexOf(button.getAttribute('data-do')) < 0) return;
      ev.preventDefault(); ev.stopPropagation();
      if (ev.repeat) return;
      destructiveHeld = ev.key;
      button.click();
    }, true);
    document.addEventListener('keyup', function (ev) {
      if (ev.key === destructiveHeld) { destructiveHeld = ''; ev.preventDefault(); }
    });
    window.addEventListener('blur', function () { destructiveHeld = ''; resetDestructive(); });
    askEl = document.createElement('div');
    askEl.id = 'ts-ask';
    askEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(askEl);
    root.querySelector('#' + ID + '-close').onclick = close;
    root.querySelector('#' + ID + '-help').onclick = help;
    root.querySelector('#' + ID + '-settings').onclick = settings;

    /*
      Escape closes it, and the page has to handle that itself.

      While the browser holds the keyboard no plugin can see a key: focus
      raises DInputHook::ChromeFocus and buttonEvent goes deaf. That is
      written out at length in thornswood-bridge.js and is the reason every
      panel on this server answers its own Escape.
    */
    document.addEventListener('keydown', function (ev) {
      if (!shown || escHost) { return; }
      if (ev.key === 'Escape') {
        ev.preventDefault();
        if (ev.repeat) return;
        if (destructiveArm) resetDestructive(); else close();
      }
    });
    return root;
  }

  function closesLine() { return 'Escape closes this.'; }

  // The double quote too, since a request's key goes in an attribute, which
  // is double quoted (#4475), and a group book's name can hold one.
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // In place, so the focused control outlasts the update (#4475).
  function put(host, html, subject) {
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(host, html, subject); } else { host.innerHTML = html; }
  }

  var staffFilter = '';
  function staffActionAllowed(key) {return data.staffPermissions?!!data.staffPermissions[key]:!(/Admin$/.test(key))||!!data.staffAdmin;}
  function drawStaffOnline(body) {
    var rows = Array.isArray(data.staffOnline) ? data.staffOnline : [];
    var html = '<h3>Online (' + rows.length + ')</h3><input id="' + ID + '-staff-search" aria-label="Find character" placeholder="Character, Discord name or account" value="' + esc(staffFilter) + '">';
    rows.filter(function (r) {
      return !staffFilter || (String(r.name)+' #'+r.p+' '+(r.discordName||'')+' '+(r.account||'')).toLowerCase().indexOf(staffFilter.toLowerCase()) >= 0;
    }).forEach(function (r) {
      html += '<div class="row"><span class="nm">' + esc(r.name) + ' <small>#' + r.p + '</small>' +
        (r.admin ? ' <span class="tag">Admin</span>' : (r.staff ? ' <span class="tag">Staff</span>' : '')) +
        (r.tags||[]).map(function(t){return ' <span class="tag">'+esc(t)+'</span>';}).join('') +
        (r.account?' <small>Discord: '+esc(r.discordName||'')+' · '+esc(r.account)+'</small>':'')+'</span>';
      if (!r.me) {
        html += '<span class="tools">';
        var actions=[['goto','Go to','movement'],['bring','Bring','movement'],['kick','Kick','kick'],
          [r.frozen?'unfreeze':'freeze',r.frozen?'Release':'Freeze','movement'],
          [r.silenced?'unsilence':'silence',r.silenced?'Unsilence':'Silence','reports'],
          ['warn','Warn','reports'],['ban','Ban','ban']];
        if(r.down)actions.push(['stand','Stand up','progression']);
        actions.push(['heal','Heal','progressionAdmin'],['repair','Repair gear','progressionAdmin'],
          ['pk','PK','banAdmin'],['resettree','Reset tree','progressionAdmin'],
          ['resetclass','Restore class change','progressionAdmin'],['resetprofession','Restore profession change','progressionAdmin']);
        actions.forEach(function(a){
          if(staffActionAllowed(a[2]))html+='<button data-staff="'+a[0]+'" data-pid="'+r.p+'">'+a[1]+'</button>';
        });
        html += '</span>';
      }
      html += '</div>';
    });
    var oldFind = body.querySelector('#' + ID + '-staff-search');
    var oldCaret = oldFind && document.activeElement === oldFind ? oldFind.selectionStart : null;
    put(body,html);
    var find = body.querySelector('#' + ID + '-staff-search');
    if (find && oldCaret !== null) { find.focus(); find.setSelectionRange(oldCaret,oldCaret); }
    if (find) find.oninput = function () {
      var caret = find.selectionStart; staffFilter = find.value; drawStaffOnline(body);
      var again = body.querySelector('#' + ID + '-staff-search'); again.focus(); again.setSelectionRange(caret,caret);
    };
    Array.prototype.forEach.call(body.querySelectorAll('[data-staff]'),function (button) {
      button.onclick = function () {
        var pid = Number(button.getAttribute('data-pid')), action = button.getAttribute('data-staff');
        var row = (data.staffOnline || []).filter(function(r){return r.p===pid && !r.me;})[0];
        if (!row || !Number.isSafeInteger(pid)) return;
        if (action === 'goto' || action === 'bring') net('/' + action + ' #' + pid);
        else if (action === 'heal' || action === 'repair') {
          if (staffActionAllowed('progressionAdmin')) net('/' + (action === 'heal' ? 'heal' : 'repairgear') + ' for #' + pid);
        } else if (['resettree','resetclass','resetprofession'].indexOf(action)>=0 && staffActionAllowed('progressionAdmin')) {
          var kind = action.slice(5);
          window.thornswoodMenu.confirmChoice('Reset ' + kind,'Apply this progression reset to ' + row.name + '?',function () {
            net('/resetprogression ' + kind + ' #' + pid);
          });
        } else if(action==='ban'||action==='silence'){
          window.thornswoodMenu.durationReason(action==='ban'?'Ban character '+row.name:'Silence '+row.name,action==='ban',function(length,reason){net('/'+action+' #'+pid+' '+length+' '+reason);});
        } else if(action==='stand'||action==='warn'||action==='freeze'){
          window.thornswoodMenu.reasonAction((action==='stand'?'Stand up ':action==='warn'?'Warn ':'Freeze ')+row.name,function(reason){net(action==='stand'?'/downstaff up '+pid+' '+reason:'/'+action+' #'+pid+' '+reason);});
        } else if(action==='unsilence'||action==='unfreeze'){
          window.thornswoodMenu.confirmChoice('Confirm '+action,'Apply this action to '+row.name+'?',function(){net('/'+action+' #'+pid);});
        } else if (action === 'kick' || (action === 'pk' && staffActionAllowed('banAdmin'))) {
          window.thornswoodMenu.reasonAction(action === 'kick' ? 'Kick ' + row.name : 'PK ' + row.name,function (reason) {
            net('/' + action + ' #' + pid + ' ' + reason);
          });
        }
      };
    });
  }
  function updateSpeaking() {
    if (!shown || !escHost || escSection !== 'online' || !root) return;
    var voice = window.thornswoodVoice;
    var who = voice && voice.who ? voice.who() : {};
    Array.prototype.forEach.call(root.querySelectorAll('[data-speaking]'), function (node) {
      var pid = Number(node.getAttribute('data-speaking'));
      var person = who[pid];
      node.hidden = !(person && person.talk && !person.hush && !(voice.isMuted && voice.isMuted(pid)));
    });
  }
  function draw() {
    resetDestructive();
    if (!root) { return; }
    var body = root.querySelector('#' + ID + '-body');
    var sub = root.querySelector('#' + ID + '-sub');
    var foot = root.querySelector('#' + ID + '-foot');
    if (!data) {
      put(body, '<div class="none">Waiting for the server.</div>');
      sub.textContent = '';
      foot.textContent = '';
      return;
    }

    var html = '';

    if (escHost && escSection === 'staff-online') {
      drawStaffOnline(body);
      sub.textContent = '';
      foot.textContent = '';
      return;
    }

    var offers = incomingOffers();
    for (var offerAt = 0; offerAt < offers.length; offerAt++) {
      var offer = offers[offerAt];
      var rowKey = offer.id || [offer.kind, offer.from, offer.about || ''].join(':');
      html += '<div class="ask" data-row-key="offer:' + esc(rowKey) + '">' + requestCard(offer) + '</div>';
    }

    var iLead = false;
    if (data.party) {
      for (var leadI = 0; leadI < data.party.length; leadI++) {
        if (data.party[leadI].me && data.party[leadI].leader) { iLead = true; }
      }
    }

    html += '<div data-esc-part="party"><h3>Your party</h3>';
    if (!data.party || !data.party.length) {
      html += '<div class="none">Not in a party. Look at somebody and press the party key to ' +
              'ask them, or press Ask to party beside a friend below.</div>';
    } else {
      for (var i = 0; i < data.party.length; i++) {
        var m = data.party[i];
        var whoId = m.p != null ? m.p : m.name;
        html += '<div class="row"><span class="dot' + (m.on ? ' on' : '') + '"></span>' +
                '<span class="nm">' + esc(m.name) + (m.me ? ' (you)' : '') + '</span>' +
                (m.leader ? '<span class="tag p">leader</span>' : '') +
                (!m.me && m.on && window.thornswoodManeuvers && window.thornswoodManeuvers.canCover && window.thornswoodManeuvers.canCover()
                  ? '<span class="tools"><button data-do="cover" data-who="' + esc(whoId) + '">Cover</button></span>' : '') +
                (!m.me && iLead
                  ? '<span class="tools"><button data-do="kick" data-who="' + esc(whoId) + '">Kick</button>' +
                    '<button data-do="lead" data-who="' + esc(whoId) + '">Lead</button></span>'
                  : '') +
                '</div>';
      }
      html += '<div class="row" style="border:none;background:none;padding-left:2px">' +
              '<span class="nm">' + data.together +
              (data.together === 1 ? ' of them is here with you' : ' of them are here with you') +
              '. ' + (data.together ? ('Work counts ' + data.bonus + '% more.')
                                    : ('Be in the same place for ' + data.bonus + '% more from your work.')) +
              '</span><span class="tools">' +
              (iLead ? '<button data-do="disband">Disband</button>' : '') +
              '<button data-do="leave">Leave</button></span></div>';
    }
    html += '</div>';

    html += '<div data-esc-part="friends"><h3>Friends</h3>';
    if (!data.friends || !data.friends.length) {
      html += '<div class="none">Nobody yet. Look at somebody and press the friend key.</div>';
    } else {
      /*
        EVERY BUTTON ON A FRIEND'S ROW SENDS THEIR PROFILE ID (#1695), never
        the name drawn there. The list is kept by profile, and a friend whose
        character ended comes back as the same profile under a new name; the
        server finds whoever that profile is playing now.
      */
      for (var j = 0; j < data.friends.length; j++) {
        var f = data.friends[j];
        var friendId = f.p != null ? f.p : f.name;
        html += '<div class="row"><span class="dot' + (f.on ? ' on' : '') + '"></span>' +
                '<span class="nm">' + esc(f.name) + '</span>' +
                (f.party ? '<span class="tag p">party</span>' : '') +
                (f.muted ? '<span class="tag m">muted</span>' : '') +
                (f.textOff ? '<span class="tag m">text hidden</span>' : '') +
                (f.nameOff ? '<span class="tag m">name hidden</span>' : '') +
                '<span class="tools">' +
                (f.on && !f.party ? '<button data-do="ask" data-who="' + esc(friendId) + '">Ask to party</button>' : '') +
                '<button data-do="mute" data-who="' + esc(friendId) + '">' + (f.muted ? 'Unmute voice' : 'Mute voice') + '</button>' +
                '<button data-do="mtext" data-who="' + esc(friendId) + '">' + (f.textOff ? 'Show text' : 'Hide text') + '</button>' +
                '<button data-do="mname" data-who="' + esc(friendId) + '">' + (f.nameOff ? 'Show name' : 'Hide name') + '</button>' +
                '<button data-do="drop" data-who="' + esc(friendId) + '">Remove</button>' +
                '</span></div>';
      }
    }
    html += '<div class="row" style="border:none;background:none;padding-left:2px">' +
            '<span class="nm">' + (data.namesAll ? 'Every name above a head is hidden.' : 'Names above heads are shown.') +
            '</span><button data-do="nameall">' + (data.namesAll ? 'Show names' : 'Hide every name') + '</button></div>';
    html += '</div>';

    /*
      NEAR YOU AND MUTED AND HIDDEN (#1628). Everything the look prompt's
      keys do, and text and a name for somebody who is not a friend, without
      a line typed in the chat. Near you is the server's near list, the one
      the look prompt reads; Add friend and Trade send the form id the way Y
      and H do, and the three switches send the profile id the friend rows
      send. Muted and hidden is everybody switched off, friend or not, here
      or not, so each one can be switched back on.
    */
    /*
      Dye hair (#2675), only while the server says you carry a hair dye:
      one button per dye beside each person, an offer they answer.
    */
    var dyes = [];
    if (Array.isArray(data.dyes)) {
      for (var di = 0; di < data.dyes.length; di++) {
        var dy = data.dyes[di];
        if (dy && typeof dy.id === 'string' && /^[a-z0-9-]+$/.test(dy.id)) { dyes.push(dy); }
      }
    }
    function dyeButtons(id) {
      var b = '';
      for (var dj = 0; dj < dyes.length; dj++) {
        b += '<button data-do="dye" data-who="' + esc(id) + '" data-dye="' + esc(dyes[dj].id) + '">' +
             (dyes.length === 1 ? 'Dye hair' : 'Dye: ' + esc(dyes[dj].name || dyes[dj].id)) + '</button>';
      }
      return b;
    }
    if (escHost && Array.isArray(data.online)) {
      html += '<div data-esc-part="online"><h3>Online (' + data.online.length + ')</h3>' +
        '<div class="row"><span class="nm">Sort</span><span class="tools">' +
        '<button data-do="sortname"' + (onlineSort === 'name' ? ' disabled' : '') + '>Name</button>' +
        '<button data-do="sortnear"' + (onlineSort === 'near' ? ' disabled' : '') + '>Nearest</button></span></div>';
      var roster = data.online.slice().sort(function (a,b) {
        return Number(b.me) - Number(a.me) ||
          (onlineSort === 'near' ? Number(a.nearest) - Number(b.nearest) : String(a.name).localeCompare(String(b.name))) ||
          Number(a.p) - Number(b.p);
      });
      roster.forEach(function (person) {
        var nearby = (data.near || []).filter(function (n) { return n.p === person.p; })[0];
        html += '<div class="row"><span class="dot on"></span><span class="nm">' + esc(person.name) +
          ' <small>#' + esc(person.p) + '</small> <small data-speaking="' + esc(person.p) + '" hidden>Speaking</small></span>' +
          (person.me ? '<span class="tag">You</span>' : '<span class="tools">' +
            (nearby ? '<button data-do="trade" data-who="' + esc(nearby.id) + '">Trade</button>' +
            (nearby.party ? '' : '<button data-do="ask" data-who="' + esc(nearby.id) + '">Invite</button>') +
            (nearby.friend ? '' : '<button data-do="befriend" data-who="' + esc(nearby.id) + '">Add friend</button>') +
            (nearby.cart ? '<button data-do="raid" data-who="' + esc(nearby.id) + '">Raid cart</button>' : '') +
            dyeButtons(nearby.id) : '') +
            switches(person) + '<button data-do="' + (person.blocked ? 'unblock' : 'block') + '" data-who="' +
            esc(person.p) + '">' + (person.blocked ? 'Unblock' : 'Block') + '</button>' +
            '<button data-do="report" data-who="'+esc(person.p)+'">Report</button></span>') + '</div>';
      });
      html += '</div>';
    }
    if (!escHost || !Array.isArray(data.online)) {
    html += '<div data-esc-part="online"><h3>Near you</h3>';
    if (!data.near || !data.near.length) {
      html += '<div class="none">Nobody close enough to look at.</div>';
    } else {
      for (var ni = 0; ni < data.near.length; ni++) {
        var nr = data.near[ni];
        html += '<div class="row"><span class="nm">' + esc(nr.name) + '</span>' +
                (nr.friend ? '<span class="tag">friend</span>' : '') +
                (nr.party ? '<span class="tag p">party</span>' : '') +
                '<span class="tools">' +
                (nr.friend ? '' : '<button data-do="befriend" data-who="' + esc(nr.id) + '">Add friend</button>') +
                '<button data-do="trade" data-who="' + esc(nr.id) + '">Trade</button>' +
                // A trade cart on the road goes with its driver (#3158): Raid cart opens it.
                (nr.cart ? '<button data-do="raid" data-who="' + esc(nr.id) + '">Raid cart</button>' : '') +
                dyeButtons(nr.id) +
                switches(nr) +
                '</span></div>';
      }
    }
    html += '</div>';
    }

    /*
      A cart its driver left on the road, standing where they left it (#4677):
      anybody this close may raid it until the driver comes back. Only shown
      when there is one.
    */
    if (Array.isArray(data.leftCarts) && data.leftCarts.length) {
      html += '<div><h3>Carts left on the road</h3>';
      for (var li2 = 0; li2 < data.leftCarts.length; li2++) {
        var lc = data.leftCarts[li2];
        if (!lc || typeof lc.id !== 'string' || !/^[0-9a-f]{1,8}$/.test(lc.id)) { continue; }
        html += '<div class="row"><span class="nm">' + esc(lc.name || 'somebody') + '\'s cart' +
                (lc.to ? ', bound for ' + esc(lc.to) : '') + '</span>' +
                '<span class="tools"><button data-do="raid" data-who="' + esc(lc.id) + '">Raid cart</button></span></div>';
      }
      html += '</div>';
    }

    html += '<div data-esc-part="online"><h3>Muted and hidden</h3>';
    if (!data.hidden || !data.hidden.length) {
      html += '<div class="none">Nobody. Mute stops their voice, Text their lines in the chat, ' +
              'and Name the name above their head, for you alone.</div>';
    } else {
      for (var hi = 0; hi < data.hidden.length; hi++) {
        var hr = data.hidden[hi];
        html += '<div class="row"><span class="dot' + (hr.on ? ' on' : '') + '"></span>' +
                '<span class="nm">' + esc(hr.name) + '</span>' +
                '<span class="tools">' + switches(hr) + '</span></div>';
      }
    }
    html += '</div>';

    /*
      The two things that were asked for and are not here. Said on the panel
      rather than left out, because a missing feature nobody mentions reads as
      a broken one.
    */
    /*
      THE NOTE THAT USED TO SAY THESE WERE MISSING. They are not any more, and
      what is left of it is the one honest caveat: the strip is ours and not
      Skyrim's compass, and it is worth saying so rather than letting somebody
      wonder why the game's own compass never changed.
    */
    /*
      VOICE AS WORDS (#7845). Your own voice shown as words above your head
      starts on, other people's start on (decided on #2475 and #4605). Each
      button sends the state it names, so a second press before the server
      answers cannot flip it back. An older server that does not send a choice keeps sharing off
      until it sends the character’s saved preference.
    */
    var cap = data.captions || {};
    var capShare = cap.share === true, capSee = cap.see !== false;
    html += '<div data-esc-part="online"><h3>Voice as words</h3>' +
            '<div class="row"><span class="nm">Show my voice as words: ' + (capShare ? 'on' : 'off') +
            '</span><span class="tools"><button data-do="capshare" data-who="' + (capShare ? 'off' : 'on') + '">' +
            (capShare ? 'Turn off' : 'Turn on') + '</button></span></div>' +
            '<div class="row"><span class="nm">See other people\'s words: ' + (capSee ? 'on' : 'off') +
            '</span><span class="tools"><button data-do="capsee" data-who="' + (capSee ? 'off' : 'on') + '">' +
            (capSee ? 'Turn off' : 'Turn on') + '</button></span></div>' +
            '</div>';

    html += '<div data-esc-part="party"><h3>Finding each other</h3><div class="note">' +
            'Everybody in your party has their name in green above their head, ' +
            'a marker on your map, and an arrow on the strip under your compass ' +
            'with how far away they are. Green on the strip means the same room ' +
            'as you, gold means somewhere else. ' +
            'The strip is ours rather than Skyrim\'s own compass: that one only ' +
            'draws quest targets and map markers, and putting people on it needs ' +
            'a change inside the game files rather than on this server.' +
            '</div></div>';

    put(body, html);
    updateSpeaking();
    Array.prototype.forEach.call(body.querySelectorAll('[data-esc-part]'), function (part) { part.hidden = !!escHost && part.getAttribute('data-esc-part') !== escSection; });
    sub.textContent = (data.friends ? data.friends.length : 0) + ' friend' +
                      ((data.friends && data.friends.length === 1) ? '' : 's');
    foot.textContent = closesLine();

    var buttons = body.querySelectorAll('button[data-do]');
    for (var k = 0; k < buttons.length; k++) {
      buttons[k].onclick = function () {
        var verb = this.getAttribute('data-do');
        var who = this.getAttribute('data-who') || '';
        if (verb === 'disband' || verb === 'kick' || verb === 'drop') {
          confirmDestructive(this, verb, who); return;
        }
        if (verb === 'yes' || verb === 'no') {
          if (!shown || !root.contains(this)) return;
          answerRequest(verb, this.getAttribute('data-offer') || '');
        }
        else if (verb === 'sortname' || verb === 'sortnear') { onlineSort = verb === 'sortnear' ? 'near' : 'name'; draw(); }
        else if (verb === 'leave') { net('/party leave'); }
        else if (verb === 'cover') { window.thornswoodManeuvers.cover(Number(who)); close(); }
        else if (verb === 'lead') { net('/party lead ' + who); }
        else if (verb === 'ask') { net('/party ' + who); }
        else if (verb === 'mute') { net('/mute ' + who); }
        else if (verb === 'block' || verb === 'unblock') { net('/mute ' + verb + ' ' + who); }
        else if(verb==='report') {
          var pid=Number(who),target=(data.online||[]).find(function(row){return row.p===pid&&!row.me;});
          if(!target||!Number.isSafeInteger(pid)||pid<=0||!window.thornswoodMenu)return;
          var reporter=data.me;
          window.thornswoodMenu.reasonAction('Report '+target.name+' #'+pid,function(reason){
            if(data&&data.me===reporter)net('/report #'+pid+' '+reason);
          },'Send a private report to staff with recent nearby text and the reported character’s location if online. Describe what happened.');
        }
        else if (verb === 'mtext') { net('/mute text ' + who); }
        else if (verb === 'mname') { net('/hidename ' + who); }
        else if (verb === 'nameall') { net('/hidename all'); }
        else if (verb === 'capshare') { net('/captions share ' + (who === 'on' ? 'on' : 'off')); }
        else if (verb === 'capsee') { net('/captions see ' + (who === 'on' ? 'on' : 'off')); }
        else if (verb === 'befriend') { net('/friend ' + who); }
        else if (verb === 'trade') { net('/trade ' + who); }
        else if (verb === 'raid') { net('/cart raid ' + who); }
        else if (verb === 'dye') { net('/hairdye offer ' + who + ' ' + (this.getAttribute('data-dye') || '')); }
      };
    }
  }

  function resetDestructive() {
    if (destructiveArm) {
      destructiveArm.button.textContent = destructiveArm.text;
      destructiveArm.button.removeAttribute('data-confirm');
    }
    destructiveArm = null;
    if (destructiveTimer) clearTimeout(destructiveTimer);
    destructiveTimer = 0;
  }

  function destructiveTarget(verb, who) {
    if (!data || !Number.isSafeInteger(data.me) || data.me <= 0) return null;
    var rows = verb === 'drop' ? data.friends : data.party;
    if (!Array.isArray(rows)) return null;
    var target = null, leader = false;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].p) === who) target = rows[i];
      if (rows[i].p === data.me && rows[i].me && rows[i].leader) leader = true;
    }
    if (verb === 'drop') {
      return target && Number.isSafeInteger(target.p) && target.p > 0
        ? { me: data.me, target: target, line: '/friend remove ' + target.p,
            words: 'remove ' + target.name + ' from friends' } : null;
    }
    var intent = data.partyIntent;
    if (!leader || !intent || !/^[a-f0-9]{48}$/.test(intent.id) || !/^[a-f0-9]{48}$/.test(intent.version)) return null;
    if (verb === 'kick' && (!target || !Number.isSafeInteger(target.p) || target.p <= 0 || target.p === data.me)) return null;
    return { me: data.me, party: rows, intent: intent,
      line: '/party-action-v1 ' + verb + ' ' + intent.id + ' ' + intent.version + (verb === 'kick' ? ' ' + target.p : ''),
      words: verb === 'kick' ? 'kick ' + target.name + ' from this party' : 'disband this party' };
  }

  function confirmDestructive(button, verb, who) {
    if (!shown || !root.contains(button)) return;
    var target = destructiveTarget(verb, who);
    if (!target) {
      resetDestructive();
      root.querySelector('#' + ID + '-sub').textContent = 'That action is unavailable. Review the current list.';
      return;
    }
    var snapshot = JSON.stringify(target);
    var again = destructiveArm && destructiveArm.button === button &&
      destructiveArm.snapshot === snapshot && Date.now() < destructiveArm.until;
    resetDestructive();
    if (again) {
      if (!net(target.line)) root.querySelector('#' + ID + '-sub').textContent = 'Delivery not confirmed. Check the current list before trying again.';
      return;
    }
    var armed = { button: button, text: button.textContent, snapshot: snapshot, until: Date.now() + 5000 };
    destructiveArm = armed;
    button.setAttribute('data-confirm', '');
    button.textContent = 'Press again to ' + target.words;
    destructiveTimer = setTimeout(function () { if (destructiveArm === armed) resetDestructive(); }, 5000);
  }

  /* Mute voice, Hide text and Hide name for one person, by profile id, the way a friend's are. */
  function switches(r) {
    return '<button data-do="mute" data-who="' + esc(r.p) + '">' + (r.muted ? 'Unmute voice' : 'Mute voice') + '</button>' +
           '<button data-do="mtext" data-who="' + esc(r.p) + '">' + (r.textOff ? 'Show text' : 'Hide text') + '</button>' +
           '<button data-do="mname" data-who="' + esc(r.p) + '">' + (r.nameOff ? 'Show name' : 'Hide name') + '</button>';
  }

  function offerWords(kind, about) {
    if (kind === 'friend') { return 'wants to be friends.'; }
    if (kind === 'party') { return 'is asking you to join their party.'; }
    if (kind === 'apprentice') { return 'offers to take you on as an apprentice.'; }
    // A hair dye (#2675): nothing is used and nothing written until Accept.
    if (kind === 'dye') { return 'offers to dye your hair with ' + (about || 'a hair dye') + '.'; }
    // A group book invite, "the business The Bee" (#1591). Accept joins it.
    if (kind === 'book') { return 'invites you into ' + (about || 'a group book') + '.'; }
    return 'is offering to trade.';
  }

  function incomingOffers() {
    if (!data) return [];
    if (Array.isArray(data.offers)) {
      return data.offers.filter(function (o) { return o && /^[a-f0-9]{32}$/.test(o.id); });
    }
    // A client still connecting to the previous server shows its single offer.
    return data.offer ? [data.offer] : [];
  }

  function requestLeft(offer) {
    return Number.isFinite(offer.expiresAt) && Number.isFinite(data.at) ?
      Math.max(0, offer.expiresAt - data.at - (Date.now() - receivedAt)) : null;
  }

  function requestCard(offer, hotkeys, more) {
    var id = offer.id ? ' data-offer="' + esc(offer.id) + '"' : '';
    var accept = hotkeys && acceptKey ? '<kbd>' + esc(acceptKey) + '</kbd>' : '';
    var refuse = hotkeys && refuseKey ? '<kbd>' + esc(refuseKey) + '</kbd>' : '';
    var additional = more ? ' · ' + more + ' more in your inbox' : '';
    return '<span class="who"><span class="kicker">Request' + additional + '</span><b>' + esc(offer.name) + '</b> ' +
      esc(offerWords(offer.kind, offer.about)) + (Number.isFinite(offer.expiresAt) && Number.isFinite(data.at) ?
        '<span class="request-clock" data-clock="' + esc(offer.id) + '"><progress value="' + Math.max(0, offer.durationMs || 45000) + '" max="' + Math.max(1, offer.durationMs || 45000) + '" aria-label="Time remaining"></progress><span></span></span>' : '') + '</span>' +
      '<button class="go" data-do="yes"' + id + '>Accept' + accept + '</button>' +
      '<button data-do="no"' + id + '>Refuse' + refuse + '</button>';
  }

  function answerRequest(verb, id) {
    if (verb !== 'yes' && verb !== 'no') return;
    var offers = incomingOffers();
    if (!Array.isArray(data && data.offers)) {
      if (!id && offers.length) net('/' + verb);
      return;
    }
    if (!id || requestAnswers[id] || !offers.some(function (o) { return o.id === id && requestLeft(o) !== 0; })) return;
    if (net('/request-answer-v1 ' + verb + ' ' + id)) requestAnswers[id] = true;
  }

  function drawAsk() {
    if (!askEl) return;
    // With the Esc menu open its inbox has them.
    var offers = shown || (window.thornswoodMenu && window.thornswoodMenu.isOpen()) ? [] : incomingOffers().filter(function (o) { return requestLeft(o) !== 0; });
    // Keep the prompt stable when another request arrives. The P panel lists
    // every request and can answer them in any order.
    var offer = offers.find(function (o) { return o.id === shownRequest; }) || offers[0];
    var id = (offer && offer.id) || '';
    var next = offer ? '<div class="card">' + requestCard(offer, !!id, offers.length - 1) + '</div>' : '';
    if (askHtml !== next) {
      askHtml = next;
      askEl.innerHTML = next;
      var buttons = askEl.querySelectorAll('button[data-do]');
      for (var i = 0; i < buttons.length; i++) {
        buttons[i].onclick = function () {
          if (shown || !askEl.contains(this)) return;
          answerRequest(this.getAttribute('data-do'), this.getAttribute('data-offer') || '');
        };
      }
    }
    if (id === shownRequest) return;
    shownRequest = id;
    // The plugin captures an ID before its asynchronous page call. A stale
    // press therefore cannot answer a prompt that has since replaced it.
    tell('request ' + (id || 'none'));
  }

  function tickRequests() {
    if (!data) return;
    var offers = incomingOffers();
    if (!offers.length || offers.every(function (o) { return requestLeft(o) === null; })) {
      if (requestTick) { clearInterval(requestTick); requestTick = null; }
      return;
    }
    var clocks = document.querySelectorAll ? document.querySelectorAll('.request-clock') : [];
    for (var i = 0; i < clocks.length; i++) {
      var clock = clocks[i];
      var offer = offers.find(function (o) { return o.id === clock.getAttribute('data-clock'); });
      if (!offer) continue;
      var left = requestLeft(offer);
      var progress = clock.querySelector('progress');
      var words = clock.querySelector('span');
      if (progress) progress.value = left;
      if (words) words.textContent = left ? Math.ceil(left / 1000) + 's' : 'Expired';
      if (!left && clock.closest) {
        var card = clock.closest('.ask');
        if (card) Array.prototype.forEach.call(card.querySelectorAll('button[data-do]'), function (button) { button.disabled = true; });
      }
    }
    drawAsk();
    if (window.thornswoodMenu && window.thornswoodMenu.drawInbox) window.thornswoodMenu.drawInbox();
    if (!shown) {
      var current = offers.find(function (o) { return o.id === shownRequest; });
      var clock = askEl && askEl.querySelector('.request-clock');
      if (current && clock) {
        var progress = clock.querySelector('progress'), words = clock.querySelector('span');
        var left = requestLeft(current);
        if (progress) progress.value = left;
        if (words) words.textContent = Math.ceil(left / 1000) + 's';
      }
    }
    if (offers.every(function (o) { return requestLeft(o) === 0; }) && requestTick) {
      clearInterval(requestTick); requestTick = null;
    }
  }

  function open() {
    if (!escHost && window.thornswoodMenu && window.thornswoodMenu.openExisting) { if (window.thornswoodMenu.openExisting('online')) return; }
    build();
    if (shown) { return; }
    shown = true;
    root.className = 'on';
    drawAsk();
    draw();
    tickRequests();
    if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2'));
    tell('opened');
  }

  function close() {
    if (escHost && window.thornswoodMenu) { window.thornswoodMenu.requestClose(); return; }
    if (!shown) { return; }
    resetDestructive(); destructiveHeld = '';
    shown = false;
    if (root) {
      // Retire only this request's controls; unrelated party rows stay intact.
      var inline = root.querySelectorAll('.ask');
      for (var i = 0; i < inline.length; i++) inline[i].innerHTML = '';
      root.className = '';
    }
    drawAsk();
    tickRequests();
    tell('closed');
  }

  function toggle() { if (shown) { close(); } else { open(); } }

  /*
    Help, beside Close (#1633): the help panel on its People topic, and this
    one put down. Patrick's answer on #1633: a Help button on the K, P and J
    panels as well as the help key. The help opens first, so the keyboard is
    never let go between the two.
  */
  function help() {
    try { if (window.thornswoodHelp) { window.thornswoodHelp.open('people'); } } catch (e) { }
    close();
  }

  /* Settings beside Help (#3126): the Settings panel, the same way. */
  function settings() {
    try { if (window.thornswoodSettings) { window.thornswoodSettings.open(); } } catch (e) { }
    close();
  }

  window.thornswoodParty = {
    /* For the Esc menu's Online, Party and Friends pages: the social view as the server sent it, and the party's places and health. */
    view: function () { return data; },
    members: function () { return members; },
    setMembers: function (m) {
      members = m || {};
      if (window.thornswoodMenu && window.thornswoodMenu.refreshTabs) window.thornswoodMenu.refreshTabs();
    },
    /* For the Esc menu's inbox: what waits for an answer, each with the time left (null when the server gave none). */
    requests: function () {
      return incomingOffers().filter(function (o) { return requestLeft(o) !== 0 && !requestAnswers[o.id]; }).map(function (o) {
        return { id: o.id || '', kind: o.kind, name: o.name, words: offerWords(o.kind, o.about), left: requestLeft(o), lasts: o.durationMs || 45000 };
      });
    },
    answer: answerRequest,
    /* For the Esc menu's search: the people on, by name or number. */
    find: function (query) {
      return ((data && data.online) || []).filter(function (r) {
        return (r.name + ' ' + r.p).toLowerCase().indexOf(query) >= 0;
      }).map(function (r) {
        return { label: r.name, where: String(r.p), go: function () { window.thornswoodMenu.openTab('online'); } };
      });
    },
    staffOnline: function () { return !!(data && Array.isArray(data.staffOnline)); },
    attachEsc: function (host, key) {
      build(); escHost = host; host.appendChild(root); shown = true; root.className = 'on esc-embedded';
      escSection = key || 'party'; drawAsk();
      draw(); return true;
    },
    detachEsc: function () {
      if (!escHost) return;
      escHost = null; shown = false; document.body.appendChild(root); root.className = '';
      resetDestructive(); destructiveHeld = ''; drawAsk();
    },
    open: open,
    close: close,
    toggle: toggle,
    drawPrompt: drawAsk,
    /* Names over people and voice as words, for Settings. */
    choices: function () {
      var cap = (data && data.captions) || {};
      return { names: !(data && data.namesAll), share: cap.share === true, see: cap.see !== false };
    },
    choose: function (which, on) {
      if (which === 'names') { if (!!on !== this.choices().names) net('/hidename all'); return; }
      net('/captions ' + (which === 'share' ? 'share ' : 'see ') + (on ? 'on' : 'off'));
    },
    isOpen: function () { return shown; },
    setRequestKeys: function (accept, refuse) {
      acceptKey = String(accept || '');
      refuseKey = String(refuse || '');
      drawAsk();
    },
    answerPrompt: function (verb, id) {
      if (!shown && id && id === shownRequest) answerRequest(verb, id);
    },
    setData: function (d) {
      if (!d || !data || d.me !== data.me) requestAnswers = Object.create(null);
      if (!data || !d || data.me !== d.me || data.at !== d.at) receivedAt = Date.now();
      data = d || null;
      if (window.thornswoodMenu && window.thornswoodMenu.refreshTabs) window.thornswoodMenu.refreshTabs();
      var active = incomingOffers();
      if (active.some(function (o) { return requestLeft(o) > 0; }) && !requestTick) requestTick = setInterval(tickRequests, 250);
      if (!active.length && requestTick) { clearInterval(requestTick); requestTick = null; }
      Object.keys(requestAnswers).forEach(function (id) {
        if (!active.some(function (o) { return o.id === id; })) delete requestAnswers[id];
      });
      build();
      drawAsk();
      if (shown) { draw(); }
      tickRequests();
    },

    /*
      Where your party is, handed over by thornswood-front.js.

      It comes from the plugin rather than from the server's own push to this
      page, because the plugin is already reading that property for the map
      markers and a page cannot read a plugin's variables. One source, two
      uses. Only the strip reads it: the panel shows nothing of where
      anybody is, so a move redraws the strip and leaves the panel alone
      (#4475), where it used to be drawn again five times a second.
    */
    setWhere: function (list) {
      where = Array.isArray(list) ? list : [];
      ensureStrip();
      drawStrip();
    },
    /* For anybody checking whether the strip is doing anything. */
    strip: function () { return where.length; }
  };

  build();
  // Owner updates can precede this asynchronously loaded script (#1275).
  if (window.thornswoodSocialView) {
    window.thornswoodParty.setData(window.thornswoodSocialView);
  }
  tell('ready');
})();
