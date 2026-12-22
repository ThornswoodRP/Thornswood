'use strict';
/*
  WHAT EVERY PAGE OF THE ESC MENU SHARES: the menu's state, its colours, and its
  controls (buttons, rows, cards, tab buttons, the boxes that ask for a yes or a
  reason). Loaded first; thornswood-front.js injects the menu's files in the
  order its OVERLAYS list has them, and thornswood-menu.js, the frame, last.

  A PAGE IS A FILE OF ITS OWN, thornswood-menu-<page>.js. It draws into
  S.elBody and tells the menu about itself once, with K.page:

    name       what the page is called
    views      which tabs it draws, { '<tab>': function (t) }, by the tab's own
               key, 'via:<via>' for a tab the server menu block sent, or
               'from:<source>' for one thornswood-menu-tabs.js adds
    tools      which staff tools of the K view's officePage it draws,
               { '<tool>': function (cards, officePage) }
    keeps      as views, for a page that keeps its own drawing in the body
    drawnFrom  function (t): { data } this tab is drawn from, or null. The
               tab is drawn again when it changes. Without one it is the
               server menu block's view.
    beforeDraw, rootClass, holds
               before each draw; a class for the menu's root; true while the
               page must not be drawn again under a drag
    opened, chosen
               function (t): the menu opened on this tab, or it was picked.
               True when the page asked the server for what it draws.
    left       function (t): another tab was picked. t is the one left.
    unmount    the body is about to be emptied
    dirty, discard
               true while something typed is not saved; throw it away
    closed     function (wasShown, t): the menu shut, on tab t
    keydown, keydownAlways
               function (ev): a key with the menu open, or at any time. True
               when the page took it.
    isOpen     true while the page has something of its own on the screen
    character, data
               function (now, before), function (before): a new K view, or a
               new server menu view, is in
    api        functions put on window.thornswoodMenu for the front plugin,
               the server and the other panels

  What was typed and not saved is S.typed[<tab key>], and leaving the tab asks
  about it. A function another file of the menu needs goes out with K.share.
*/
(function () {
  if (window.thornswoodMenuKit) { return; }

  var ID = 'ts-menu';

  var S = {
    root: null, elBody: null, elStatus: null,
    shown: false,
    tab: '',
    office: null,            // the K view's officePage, or null
    officeAt: 0,             // when it arrived, on this machine's clock
    view: null,              // the server menu block's view, or null
    character: null,         // the K view, or null
    events: null,            // the events view, or null
    status: '', statusKind: '',
    typed: {},               // what was typed into a field and not yet saved, by tab and key
    leaveChoice: null,       // the box asking for a yes or a reason, while it is up
    officeArmed: null        // the button waiting for its second press
  };

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'menu:' + what); }
    catch (e) { /* no plugin to tell, outside the game: nothing holds the keyboard for it */ }
  }
  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) { window.thornswoodNet.say(line); return true; }
    } catch (e) { /* the line is not sent; false says so */ }
    return false;
  }
  function el(tag, cls, text) {
    var d = document.createElement(tag);
    if (tag === 'button') d.type = 'button';
    if (cls) d.className = cls;
    if (text !== undefined && text !== null) d.textContent = text;
    return d;
  }
  function cap(s) { s = String(s || ''); return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
  function fmt(n) { n = Number(n); return isFinite(n) ? String(Math.round(n * 1000) / 1000) : ''; }
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
                'September', 'October', 'November', 'December'];
  function whenOpens(ms) {
    var d = new Date(ms);
    var t = new Date();
    var hm = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    var day = new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
    var then = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    if (then === day) return 'today at ' + hm;
    if (then === day + 86400000) return 'tomorrow at ' + hm;
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' at ' + hm;
  }
  function officePage() {
    if (!S.office || typeof S.office !== 'object' || Array.isArray(S.office)) return null;
    return S.office;
  }
  function drawFoot() {
    if (!S.elStatus) return;
    S.elStatus.className = 'status' + (S.statusKind ? ' ' + S.statusKind : '');
    S.elStatus.textContent = S.status || 'Escape closes this. Escape again straight after opens Skyrim\'s own menu.';
  }
  /*
    THE LOOK IS THE K PANEL'S: its cards, rows and buttons, so the Office tab
    reads as the Office page did. No :hover and no transitions.
  */
  var styles = [[
    '#' + ID + '{position:fixed;inset:0;z-index:2147483000;display:none;',
    '  background:radial-gradient(ellipse at center,rgba(0,0,0,.50) 0%,rgba(0,0,0,.72) 100%);',
    '  font-family:"Palatino Linotype",Palatino,Georgia,serif;color:#d9cfb4}',
    '#' + ID + '.on{display:grid;place-items:center}',
    '#' + ID + '>.panel{width:960px;max-width:calc(100vw - 48px);height:calc(100vh - 96px);max-height:760px;',
    '  display:grid;grid-template-rows:auto 1fr auto;grid-template-columns:210px 1fr;',
    '  background:rgba(11,10,8,.94);border:1px solid rgba(198,170,109,.42);',
    '  outline:1px solid rgba(198,170,109,.14);outline-offset:4px;box-shadow:0 24px 80px rgba(0,0,0,.7);overflow:hidden}',
    '#' + ID + '>.panel>h2{grid-column:1 / 3;margin:0;padding:18px 24px 14px;font-size:26px;font-weight:normal;line-height:1.1;',
    '  color:#f6e9c8;border-bottom:1px solid rgba(198,170,109,.22)}',
    '#' + ID + '>.panel>.nav{overflow:auto;border-right:1px solid rgba(198,170,109,.22);padding:10px 0}',
    '#' + ID + '>.panel>.nav button{display:block;width:100%;text-align:left;border:0;border-left:3px solid transparent;',
    '  background:none;color:#d9cfb4;padding:8px 16px;font-family:inherit;font-size:15px;cursor:pointer}',
    '#' + ID + '>.panel>.nav button.on{border-left-color:#e9d19b;color:#f6e9c8;background:rgba(201,162,75,.14)}',
    '#' + ID + '>.panel>.nav button .later{display:block;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:rgba(217,207,180,.6)}',
    '#' + ID + '>.panel>.nav button .sum{display:block;font-size:12.5px;color:rgba(217,207,180,.7)}',
    '#' + ID + '>.panel>.body{overflow:auto;padding:16px 24px;font-size:15px;line-height:1.45}',
    '#' + ID + ' .lead{margin:0 0 12px;color:rgba(217,207,180,.85)}',
    '#' + ID + ' .said{color:#f6e9c8;padding:8px 12px;margin-bottom:12px;border:1px solid rgba(198,170,109,.42);background:rgba(0,0,0,.30)}',
    '#' + ID + ' .said.no{border-color:#e9a27a;color:#f6c9b0}',
    '#' + ID + ' .cards{display:grid;gap:10px}',
    '#' + ID + ' .card{border:1px solid rgba(198,170,109,.32);background:rgba(0,0,0,.22);padding:10px 14px}',
    '#' + ID + ' .card.mine{border-color:rgba(160,205,150,.85)}',
    '#' + ID + ' .card .name{font-size:16.5px;color:#f6e9c8;display:flex;align-items:baseline;gap:12px}',
    '#' + ID + ' .card .desc{font-size:13px;line-height:1.5;color:rgba(217,207,180,.78);margin-top:4px}',
    '#' + ID + ' .card .inn{font-size:12.5px;color:rgba(217,207,180,.7);font-style:italic;margin-top:3px}',
    '#' + ID + ' .card .guest{display:flex;align-items:center;gap:12px;font-size:13px;color:#d9cfb4;margin-top:5px}',
    '#' + ID + ' .card .guest.wrap{flex-wrap:wrap;gap:8px}',
    '#' + ID + ' .card .guest .who{flex:1;min-width:160px}',
    '#' + ID + ' .card .guest .dim{color:rgba(217,207,180,.7)}',
    '#' + ID + ' .card .guest input,#' + ID + ' .card .guest select{width:80px;font-family:inherit;font-size:13px;color:#d9cfb4;',
    '  background:rgba(0,0,0,.25);border:1px solid rgba(198,170,109,.42);padding:1px 6px}',
    '#' + ID + ' .stop{border:1px solid rgba(198,170,109,.55);background:rgba(0,0,0,.25);color:#e9d19b;padding:1px 9px;',
    '  font-family:inherit;font-size:12px;cursor:pointer}',
    '#' + ID + ' .tag{margin-left:auto;font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:#9fcf92;white-space:nowrap}',
    '#' + ID + ' table{border-collapse:collapse;width:100%;margin-bottom:14px}',
    '#' + ID + ' th{text-align:left;font-weight:normal;color:#e9d19b;font-size:13px;letter-spacing:.12em;text-transform:uppercase;',
    '  padding:10px 6px 4px;border-bottom:1px solid rgba(198,170,109,.22)}',
    '#' + ID + ' td{padding:4px 6px;font-size:14px;border-bottom:1px solid rgba(198,170,109,.08)}',
    '#' + ID + ' td input{width:90px;font-family:inherit;font-size:14px;color:#d9cfb4;background:rgba(0,0,0,.25);',
    '  border:1px solid rgba(198,170,109,.42);padding:1px 6px}',
    '#' + ID + ' td.dim{color:rgba(217,207,180,.6);font-size:12.5px}',
    '#' + ID + ' .row{display:flex;gap:10px;margin:6px 0 14px}',
    '#' + ID + '>.panel>.foot{grid-column:1 / 3;padding:12px 24px;border-top:1px solid rgba(198,170,109,.22);',
    '  display:flex;gap:10px;align-items:center}',
    '#' + ID + ' .foot .status{flex:1;font-size:13px;color:rgba(217,207,180,.75)}',
    '#' + ID + ' .foot .status.no{color:#f6c9b0}',
    '#' + ID + ' .foot .status.ok{color:#9fcf92}',
    '#' + ID + ' .tsbtn{font-family:inherit;cursor:pointer;border:1px solid rgba(198,170,109,.55);background:rgba(0,0,0,.25);',
    '  color:#e9d19b;padding:6px 12px;font-size:14px;letter-spacing:.14em;text-transform:uppercase;white-space:nowrap}',
    '#' + ID + ' .tsbtn.primary{background:#c6aa6d;border-color:#e9d19b;color:#1b1205}',
    '#' + ID + ' .tsinput{box-sizing:border-box;width:min(65%,580px);padding:8px;border:1px solid var(--menu-edge,#8e7952);background:var(--menu-field,#0c0a08);color:var(--menu-bright,#fbf0d4);font:14px Segoe UI,sans-serif;border-radius:4px}',
    '#' + ID + ' textarea.tsinput{min-height:80px;resize:vertical}',
    '#' + ID + ' .role-layout{display:grid;grid-template-columns:minmax(0,3fr) minmax(190px,2fr);gap:18px;align-items:start}',
    '#' + ID + ' .role-grid{width:100%;font-size:13px;border-collapse:collapse}',
    '#' + ID + ' .role-grid th{text-align:left;font-size:12px;letter-spacing:.03em}',
    '#' + ID + ' .role-grid td{text-align:center;font-size:13px}',
    '#' + ID + ' .role-cell{min-width:42px;font:inherit;color:var(--menu-muted,#b5a48b);border:1px solid var(--menu-edge,#5b4c34);background:transparent;padding:4px 7px;cursor:pointer}',
    '#' + ID + ' .role-cell.allowed{color:var(--menu-acc,#d9b25f);background:rgba(199,170,109,.10)}',
    '#' + ID + ' .role-cell.changed{border-color:var(--menu-acc,#d9b25f)}',
    '#' + ID + ' .role-always{color:#a7ce98;font-size:12px}',
    '#' + ID + ' .role-ranks td{font-size:13px}',
    '@media(max-width:850px){#' + ID + ' .role-layout{grid-template-columns:minmax(0,1fr)}}',
    '#' + ID + '.grouped>.panel{width:var(--menu-width,1180px);max-height:860px;padding:0 24px;box-sizing:border-box;border-radius:var(--menu-round,12px);background:linear-gradient(180deg,var(--menu-bg1,#1b1712),var(--menu-bg2,#100e0b));font:var(--menu-text-size,13px) "Segoe UI",Tahoma,Arial,sans-serif;color:var(--menu-text,#e4d8bd);grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto auto auto minmax(0,1fr) auto}',
    '#' + ID + '.grouped>.panel>h2,#' + ID + '.grouped>.panel>.foot{grid-column:1}',
    '#' + ID + '.grouped>.panel>h2{grid-row:1;display:flex;align-items:center;gap:14px;padding:0;height:58px;border:0;font:19px Georgia,serif;letter-spacing:.14em;text-transform:uppercase}',
    '#' + ID + ' .menu-who,#' + ID + ' .tab-search,#' + ID + ' .menu-inbox{display:none}',
    '#' + ID + '.grouped>.panel .menu-inbox{display:inline-block;min-width:34px;height:32px;border:1px solid var(--menu-edge,#906839);border-radius:99px;font:12px "Segoe UI",sans-serif;color:var(--menu-text,#e4d8bd);background:none;cursor:pointer;letter-spacing:normal;text-transform:none}',
    '#' + ID + '.grouped>.panel>h2 .menu-who{display:block;font:12.5px "Segoe UI",sans-serif;letter-spacing:normal;text-transform:none;color:#a99c80}',
    '#' + ID + '.grouped>.panel>h2 .tab-search{display:block;position:relative;margin-left:auto}',
    '#' + ID + ' .tab-search input{box-sizing:border-box;width:280px;max-width:35vw;height:32px;border:1px solid rgba(214,178,108,.3);border-radius:99px;background:#0c0a08;color:#fbf0d4;font:12.5px "Segoe UI",sans-serif;padding:0 12px}',
    '#' + ID + ' .tab-search-results{position:absolute;top:37px;right:0;background:#1b1712;border:1px solid rgba(214,178,108,.4);z-index:5;width:280px;max-height:240px;overflow:auto}',
    '#' + ID + ' .tab-search-results:empty{display:none}',
    '#' + ID + ' .menu-leave{position:absolute;inset:0;display:grid;place-items:center;background:rgba(0,0,0,.65);z-index:20}',
    '#' + ID + ' .menu-leave .card{width:350px;background:#1b1712;box-shadow:0 15px 60px #000;padding:20px}',
    '#' + ID + ' .menu-leave .row{margin-bottom:0}',
    '#' + ID + ' .tab-search-results button{display:block;width:100%;border:0;border-bottom:1px solid rgba(214,178,108,.2);padding:8px 12px;text-align:left;background:none;color:#fbf0d4;cursor:pointer;font:12.5px "Segoe UI",sans-serif}',
    '#' + ID + '.grouped>.panel>.group-nav{grid-row:2}',
    '#' + ID + '.grouped>.panel>.section-nav{grid-row:3}',
    '#' + ID + '.grouped>.panel>.nav{grid-row:4}',
    '#' + ID + '.grouped>.panel>.body{grid-row:5}',
    '#' + ID + '.grouped>.panel>.foot{grid-row:6}',
    '#' + ID + ' .group-nav,#' + ID + ' .section-nav{display:none}',
    '#' + ID + '.grouped>.panel>.group-nav,#' + ID + '.grouped>.panel>.section-nav,#' + ID + '.grouped>.panel>.nav{display:flex;align-items:center;gap:5px;padding:6px 20px;border:0;border-bottom:1px solid rgba(198,170,109,.22);overflow:auto}',
    '#' + ID + '.grouped>.panel>.group-nav button,#' + ID + '.grouped>.panel>.section-nav button,#' + ID + '.grouped>.panel>.nav>button{width:auto;padding:8px 14px;border:0;background:none;color:#d9cfb4;cursor:pointer;font:inherit;white-space:nowrap;text-align:left}',
    '#' + ID + '.grouped>.panel>.group-nav button.on,#' + ID + '.grouped>.panel>.section-nav button.on,#' + ID + '.grouped>.panel>.nav>button.on{background:rgba(198,170,109,.14);color:#f6e9c8;border-bottom:2px solid #e9d19b}',
    '#' + ID + '.grouped>.panel>.group-nav button[data-group="Staff"]{margin-left:auto}',
    '#' + ID + '.grouped>.panel>.group-nav{gap:6px;padding:0;border-bottom:1px solid rgba(214,178,108,.2)}',
    '#' + ID + '.grouped>.panel>.group-nav button{font:15px Georgia,serif;letter-spacing:.04em;padding:8px 16px 10px;color:#a99c80}',
    '#' + ID + '.grouped>.panel>.group-nav button.on{background:none;border-bottom:2px solid #d9b25f;color:#fbf0d4}',
    '#' + ID + '.grouped>.panel>.section-nav{gap:4px;padding:12px 0 0;border:0}',
    '#' + ID + '.grouped>.panel>.section-nav button{padding:6px 14px;border:1px solid transparent;border-radius:99px;color:#a99c80;font:12.5px "Segoe UI",sans-serif}',
    '#' + ID + '.grouped>.panel>.section-nav button.on{border:1px solid rgba(214,178,108,.42);background:rgba(217,178,95,.13);color:#fbf0d4}',
    '#' + ID + '.grouped>.panel>.nav{gap:20px;padding:12px 2px 0}',
    '#' + ID + '.grouped>.panel>.nav>button{padding:0 0 9px;color:#a99c80;font:13px "Segoe UI",sans-serif}',
    '#' + ID + '.grouped>.panel>.nav>button.on{background:none;color:#d9b25f;border-bottom:2px solid #d9b25f}',
    '#' + ID + ' .rule-subnav{display:flex;flex-wrap:wrap;gap:7px;margin:0 0 14px}',
    '#' + ID + ' .rule-subnav button.on{border-color:var(--menu-acc,#d9b25f);color:var(--menu-bright,#fbf0d4);background:rgba(198,170,109,.14)}',
    '#' + ID + '.grouped>.panel>.body{padding:16px 0 18px}',
    '#' + ID + '.grouped>.panel>.foot{padding:12px 0}',
    '#' + ID + ' .esc-embedded{width:100%!important;height:100%!important;position:relative!important;inset:auto!important;display:block!important;background:none!important;z-index:auto!important;min-height:0}',
    '#' + ID + ' .esc-embedded>.panel{width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;transform:none!important;box-shadow:none!important;outline:0!important;border:0!important;background:none!important}',
    '#' + ID + ' .esc-embedded>.panel>h2,#' + ID + ' .esc-embedded>.panel>.head{display:none!important}',
    '#' + ID + ' #ts-skills.esc-embedded>.panel{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto}',
    '#' + ID + ' #ts-skills.esc-embedded>.panel>.nav{display:none}',
    '#' + ID + ' #ts-skills.esc-embedded>.panel>.body,#' + ID + ' #ts-skills.esc-embedded>.panel>.foot{grid-column:1}',
    '#' + ID + ' #ts-party.esc-embedded>.panel,#' + ID + ' #ts-journal.esc-embedded>.panel{grid-template-rows:minmax(0,1fr) auto}',
    '#' + ID + ' #ts-help.esc-embedded>.panel,#' + ID + ' #ts-settings.esc-embedded>.panel{grid-template-rows:auto minmax(0,1fr) auto}',
    '#' + ID + ' .esc-embedded [data-act="help"],#' + ID + ' .esc-embedded [data-act="settings"],#' + ID + ' .esc-embedded [data-act="close"],#' + ID + ' .esc-embedded button[id$="-close"],#' + ID + ' .esc-embedded button[id$="-settings"],#' + ID + ' .esc-embedded button[id$="-help"]{display:none!important}',
    '#' + ID + ' .esc-embedded{font:13px "Segoe UI",Tahoma,Arial,sans-serif;color:#e4d8bd}',
    '#' + ID + ' .esc-embedded .panel button{font:12.5px "Segoe UI",Tahoma,Arial,sans-serif;letter-spacing:normal;text-transform:none;border-radius:5px}',
    '#' + ID + ' .esc-embedded .panel h3{font:14px Georgia,serif;letter-spacing:normal;text-transform:none;color:#d9b25f}',
    '#' + ID + ' .esc-embedded .panel .row{margin:0}',
    '#' + ID + ' .esc-embedded .panel .card{border-radius:8px;padding:12px;background:rgba(255,236,200,.035)}',
    '#' + ID + ' #ts-party.esc-embedded>.panel>.body{padding:16px 0;gap:10px;font:13px "Segoe UI",sans-serif}',
    '#' + ID + ' #ts-party.esc-embedded>.panel .row{gap:10px;padding:4px 10px;min-height:34px;border-width:0 0 1px;background:none}',
    '#' + ID + ' #ts-party.esc-embedded>.panel .row .dot{width:8px;height:8px;border-radius:50%}',
    '#' + ID + ' #ts-party.esc-embedded>.panel .row .nm small{font-size:12px;color:#a99c80}',
    '#' + ID + ' #ts-party.esc-embedded>.panel .row .tools{gap:5px}',
    '#' + ID + ' #ts-party.esc-embedded>.panel .row .tools button{padding:4px 10px;min-height:26px}',
    '#' + ID + ' #ts-skills.esc-embedded>.panel>.body{font:13px "Segoe UI",sans-serif;padding:16px 0}',
    '#' + ID + ' #ts-skills.esc-embedded .cols{gap:18px}',
    '#' + ID + ' #ts-skills.esc-embedded .col{position:relative}',
    '#' + ID + ' #ts-skills.esc-embedded .skill{border:1px solid rgba(214,178,108,.2);border-radius:8px;margin-bottom:14px;position:relative;padding:8px 10px;background:rgba(255,236,200,.035)}',
    '#' + ID + ' #ts-skills.esc-embedded .skill:not(:last-child)::after{content:"";position:absolute;top:100%;left:50%;height:15px;width:1px;background:rgba(214,178,108,.42)}',
    '#' + ID + ' #ts-skills.esc-embedded .skill .sd{font:12px "Segoe UI",sans-serif;color:#a99c80}',
    '#' + ID + ' #ts-skills.esc-embedded .skill .sn{font:14px Georgia,serif}',
    '#' + ID + ' #ts-skills.esc-embedded .lead{font:13px "Segoe UI",sans-serif;color:#a99c80}',
    '#' + ID + '.grouped>.panel>h2,#' + ID + '.grouped>.panel>.nav>button.on{color:var(--menu-bright,#fbf0d4)}',
    '#' + ID + '.grouped>.panel>.group-nav button.on,#' + ID + '.grouped>.panel>.section-nav button.on{color:var(--menu-bright,#fbf0d4);border-color:var(--menu-acc,#d9b25f)}',
    '#' + ID + '.grouped>.panel>.nav>button.on{border-color:var(--menu-acc,#d9b25f)}',
    '#' + ID + '.grouped .esc-embedded,#' + ID + '.grouped .esc-embedded>.panel>.body{color:var(--menu-text,#e4d8bd);font-size:var(--menu-text-size,13px)}',
    '#' + ID + '.grouped .esc-embedded>.panel button,#' + ID + '.grouped .tsbtn,#' + ID + '.grouped .stop{color:var(--menu-acc,#d9b25f);border-color:var(--menu-edge,rgba(214,178,108,.42))}',
    '#' + ID + '.grouped .esc-embedded .lead,#' + ID + '.grouped .esc-embedded .skill .sd,#' + ID + '.grouped .esc-embedded .what,#' + ID + '.grouped .esc-embedded .none,#' + ID + '.grouped .desc,#' + ID + '.grouped .dim{color:var(--menu-dim,#a99c80)}',
    '#' + ID + '.grouped .esc-embedded .skill .sn,#' + ID + '.grouped .esc-embedded .label,#' + ID + '.grouped .card .name,#' + ID + '.grouped .esc-embedded .nm{color:var(--menu-bright,#fbf0d4)}',
    '#' + ID + '.grouped .esc-embedded .panel h3,#' + ID + '.grouped .esc-embedded .colhead,#' + ID + '.grouped .esc-embedded .group{color:var(--menu-acc,#d9b25f)}',
    '#' + ID + '.grouped .tab-search input,#' + ID + '.grouped .tab-search-results{background:var(--menu-field,#0c0a08);color:var(--menu-bright,#fbf0d4)}',
    '#' + ID + '.grouped .esc-embedded input,#' + ID + '.grouped .esc-embedded textarea,#' + ID + '.grouped .esc-embedded select{background:var(--menu-field,#0c0a08);color:var(--menu-bright,#fbf0d4)}',
    '#' + ID + ' .embedded-body{padding:0!important;overflow:hidden!important}',
    '#' + ID + '.portrait-live{background:rgba(0,0,0,.16)}',
    '#' + ID + '.portrait-live>.panel{background:transparent;box-shadow:none}',
    '#' + ID + '.portrait-live>.panel>h2,#' + ID + '.portrait-live>.panel>.nav,#' + ID + '.portrait-live>.panel>.group-nav,#' + ID + '.portrait-live>.panel>.section-nav,#' + ID + '.portrait-live>.panel>.foot{background:var(--menu-bg1,#1b1712)}',
    '#' + ID + ' .identity-layout{display:grid;grid-template-columns:minmax(0,1fr);gap:20px;height:100%;min-height:0}',
    '#' + ID + ' .identity-picture{display:none;min-height:240px;cursor:grab;border:1px solid var(--menu-edge,#906839);border-radius:var(--menu-round,12px);touch-action:none;user-select:none}',
    '#' + ID + ' .identity-picture:active{cursor:grabbing}',
    '#' + ID + ' .identity-picture:focus-visible{outline:2px solid var(--menu-acc,#d9b25f)}',
    '#' + ID + '.portrait-live .identity-layout{grid-template-columns:minmax(0,40%) minmax(0,1fr)}',
    '#' + ID + '.portrait-live .identity-picture{display:block}',
    '#' + ID + ' .identity-facts{overflow:auto;min-height:0;padding:14px;border-radius:var(--menu-round,12px);background:linear-gradient(180deg,var(--menu-bg1,#1b1712),var(--menu-bg2,#100e0b))}',
    '#' + ID + ' .identity-facts>.name{color:var(--menu-bright,#fbf0d4);font:26px Georgia,serif}',
    '#' + ID + ' .identity-tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:14px 0}',
    '#' + ID + ' .identity-tiles .card{min-height:55px;overflow-wrap:anywhere}',
    '@media(max-width:790px){#' + ID + ' .identity-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}'
  ].join('\n')];
  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function officeSay(line) {
    if (window.thornswoodNet && window.thornswoodNet.say) window.thornswoodNet.say(line);
    S.status = 'Sent. The server answers in the chat.'; S.statusKind = '';
    drawFoot();
  }
  var OFFICE_ARM_MS = 5000;
  function resetOfficeArm() {
    if (S.officeArmed) { S.officeArmed.button.textContent = S.officeArmed.text; }
    S.officeArmed = null;
  }
  /* Only one Office action may await its second press, for five seconds. */
  function officeButton(text, line, twice) {
    var b = el('button', 'stop', text);
    b.onclick = function (ev) {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      var again = S.officeArmed && S.officeArmed.button === b && Date.now() < S.officeArmed.until;
      resetOfficeArm();
      if (twice && !again) {
        var armed = { button: b, text: text, until: Date.now() + OFFICE_ARM_MS };
        S.officeArmed = armed;
        b.textContent = twice;
        setTimeout(function () { if (S.officeArmed === armed) resetOfficeArm(); }, OFFICE_ARM_MS);
        return;
      }
      var said = typeof line === 'function' ? line() : line;
      if (said) officeSay(said);
    };
    return b;
  }
  function officeRow(card, who, extra, buttons) {
    var row = el('div', 'guest wrap');
    var name = el('span', 'who', who);
    if (extra) name.appendChild(el('span', 'dim', ' ' + extra));
    row.appendChild(name);
    (buttons || []).forEach(function (b) { row.appendChild(b); });
    card.appendChild(row);
    return row;
  }
  function clock(ms) {
    var secs = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(secs / 60), r = secs % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }
  function confirmChoice(title, warning, run) {
    cancelLeave();
    S.leaveChoice = el('div','menu-leave');
    var card = el('div','card'); card.appendChild(el('div','name',title)); card.appendChild(el('p','desc',warning));
    var row = el('div','row'), back = el('button','tsbtn','Back'), confirm = el('button','tsbtn primary','Confirm');
    back.onclick = cancelLeave;
    confirm.onclick = function () { cancelLeave(); run(); };
    row.appendChild(back); row.appendChild(confirm); card.appendChild(row); S.leaveChoice.appendChild(card);
    S.root.appendChild(S.leaveChoice); back.focus();
  }
  function reasonAction(title, run, detail) {
    cancelLeave();
    S.leaveChoice = el('div','menu-leave');
    var card = el('div','card'); card.appendChild(el('div','name',title));
    if(detail)card.appendChild(el('div','desc',detail));
    var reason = document.createElement('textarea'); reason.setAttribute('aria-label','Reason'); reason.maxLength = 300;
    card.appendChild(reason);
    var row = el('div','row');
    var back = el('button','tsbtn','Back'), confirm = el('button','tsbtn primary','Confirm');
    confirm.disabled = true;
    reason.oninput = function () { confirm.disabled = !String(reason.value || '').trim(); };
    back.onclick = cancelLeave;
    confirm.onclick = function () {
      var text = String(reason.value || '').replace(/\s+/g,' ').trim().slice(0,300);
      if (!text) return;
      cancelLeave(); run(text);
    };
    row.appendChild(back); row.appendChild(confirm); card.appendChild(row); S.leaveChoice.appendChild(card);
    S.root.appendChild(S.leaveChoice); reason.focus();
  }
  function durationReason(title, ban, run) {
    cancelLeave();
    S.leaveChoice=el('div','menu-leave');
    var card=el('div','card');card.appendChild(el('div','name',title));
    var length=document.createElement('select');length.setAttribute('aria-label','Duration');
    var choices=ban?[['30m','30 minutes'],['2h','2 hours'],['1d','1 day'],['3d','3 days'],['1w','1 week'],['forever','Permanent']]:[['5m','5 minutes'],['15m','15 minutes'],['30m','30 minutes'],['2h','2 hours'],['1d','1 day']];
    choices.forEach(function(pair){var option=el('option','',pair[1]);option.value=pair[0];length.appendChild(option);});
    card.appendChild(length);
    var reason=document.createElement('textarea');reason.setAttribute('aria-label','Reason');reason.maxLength=300;card.appendChild(reason);
    var row=el('div','row'),back=el('button','tsbtn','Back'),confirm=el('button','tsbtn primary','Confirm');
    confirm.disabled=true;reason.oninput=function(){confirm.disabled=!String(reason.value||'').trim();};back.onclick=cancelLeave;
    confirm.onclick=function(){var text=String(reason.value||'').replace(/\s+/g,' ').trim().slice(0,300);if(!text)return;var duration=length.value;cancelLeave();run(duration,text);};
    row.appendChild(back);row.appendChild(confirm);card.appendChild(row);S.leaveChoice.appendChild(card);S.root.appendChild(S.leaveChoice);reason.focus();
  }
  function cancelLeave() {
    if (!S.leaveChoice) return;
    S.leaveChoice.remove(); S.leaveChoice = null;
  }
  function navButton(host, value, selected, attr, click) {
    var b = el('button', selected ? 'on' : '', String(value));
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', selected ? 'true' : 'false');
    b.setAttribute(attr, value);
    b.onclick = click;
    host.appendChild(b);
    return b;
  }

  // ------------------------------------------------------------ the pages --
  var pages = [], views = {}, tools = {}, keeps = {};
  function take(into, from) { for (var k in (from || {})) { if (own(from, k)) into[k] = from[k]; } }
  function page(spec) {
    pages.push(spec);
    take(views, spec.views); take(tools, spec.tools); take(keeps, spec.keeps);
  }
  /* Runs a hook on every page that has it, and says whether any of them answered true. */
  function each(hook) {
    var args = Array.prototype.slice.call(arguments, 1), any = false;
    pages.forEach(function (p) { if (p[hook] && p[hook].apply(p, args) === true) any = true; });
    return any;
  }
  function hasTab(view, key) {
    return !!view && Array.isArray(view.tabs) && view.tabs.some(function (t) { return t.key === key; });
  }

  var K = window.thornswoodMenuKit = {
    ID: ID, state: S, styles: styles, pages: pages, views: views, tools: tools, keeps: keeps,
    page: page, each: each, hasTab: hasTab,
    css: function (text) { styles.push(text); },
    share: function (what) { take(K, what); },
    frame: null,             // thornswood-menu.js, once it is in
    tell: tell, net: net, el: el, cap: cap, fmt: fmt,
    whenOpens: whenOpens, officePage: officePage, drawFoot: drawFoot, own: own, officeSay: officeSay,
    resetOfficeArm: resetOfficeArm, officeButton: officeButton, officeRow: officeRow, clock: clock, confirmChoice: confirmChoice,
    reasonAction: reasonAction, durationReason: durationReason, cancelLeave: cancelLeave, navButton: navButton
  };
  // The frame is the last file in, so a page asks it through here.
  ['draw', 'choose', 'tabOf', 'whenLeave', 'close', 'requestClose', 'refresh'].forEach(function (name) {
    K[name] = function () { return K.frame[name].apply(null, arguments); };
  });
})();
