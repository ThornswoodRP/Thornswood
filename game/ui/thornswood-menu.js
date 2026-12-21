'use strict';
/*
  THE ESC MENU (the Server Mechanics package's admin panels, adapted; Patrick,
  14 Dec 2026: "A new Esc menu, as in the package", replacing the K panel's
  Office page, which is retired).

  Escape in the world opens this for anybody it has a tab for: somebody who
  holds an office of a hold, or staff. Everybody else's Escape opens
  Skyrim's own menu as it always did. Inside it, Escape closes it, and
  Escape again straight after opens Skyrim's own menu (settings and quit),
  and so does the Skyrim's menu button. thornswood-front.js keeps Escape
  from the game's menu opener while this has a tab, and decides which of
  the two an Escape opens.

  THE TABS, each shown only to whoever may use it, the server deciding:
    Office          what the K panel's Office page held (#1638, #2551): a
                    Jarl's Court, Steward and Guards, the steward's door and
                    boards, and every staff tool on it: the world, the trade
                    ships and carts, the company's terms, the crafting tools
                    (#3167) and who is down (#6409). Drawn from the K view's
                    officePage, which thornswood-skills.js hands here.
    XP, Rest        staff's settings (Gamemaster and up), from the server
                    menu block's view (game/gamemode/server-menu.ts).
    Fishing         Gamemaster and up; comes with the fishing part of the port.
    Recipes, Weapon damage, Spell damage
                    admins; each says it needs the engine update first.

  THE CONTRACT with thornswood-front.js, thornswood-skills.js and the server:
    window.thornswoodMenu = { open(), close(), toggle(), isOpen(), has(),
                              setData(view), setOffice(officePage) }
    page -> plugin  'menu:ready' | 'menu:opened' | 'menu:closed' | 'menu:escape'
                    | 'menu:skyrim' | 'menu:has 1' | 'menu:has 0'
    page -> server  the Office tab's lines as the Office page sent them, and
                    '/menustaff view' and '/menustaff save <tab> <session>
                    <revision> <key>=<number> ...', through
                    window.thornswoodNet.say; nobody is told to type them.
  Everything on it is the server's, and the server checks every line again.
*/
(function () {
  if (window.thornswoodMenu) { return; }

  var ID = 'ts-menu';
  var root = null;
  var elNav = null, elBody = null, elStatus = null;
  var shown = false;
  var tab = '';
  var office = null;       // the K view's officePage, or null
  var officeText = 'null'; // the same as JSON, to tell a new view from the one drawn
  var staffWorldData=null, worldFilter='',worldGroup='',announcementText='',announcementWhen='',announcementBanner=true,discordText='',discordWhen='',discordIntent=null,relayIntent=null;
  var announcementShown='',announcementLayer=null,announcementHide=0;
  var events = null, eventDraft = {title:'',place:'',details:'',when:''}, eventSelected='', eventPerson='', eventQuery='', eventItem='', eventCount='1';
  var view = null;         // the server menu block's view, or null
  var status = '', statusKind = '';
  var recordFilters = {days:7,action:'',staff:'',person:''};
  var drawnKey = '';
  var hadTabs = null, lastTabKeys = '';
  var roleDraftRevision = null, rolePendingRevision = null, rolePendingAt=0;
  var baseScope = '*', baseDraftRevision = null, basePendingRevision = null, basePendingAt = 0;
  var feeHold = '', feePending=null;
  var craftingKind = 'Mining';
  var tradeFilters = {q:'',flagged:false,days:1,kind:''}, tradeDetails = -1, tradeRequested = 0;
  var treeRuleGroup = 'Skills';
  var typed = {};          // what was typed into a settings field and not yet saved, by tab and key
  var character = null, currentEmbedded = null, selectedGroup = 'You', selectedSection = '', groupsNav, sectionsNav;
  var searchBox, searchResults, heading, headingWho, inboxButton, leaveChoice = null;
  var look = {theme:0,text:13,opacity:100,corners:8,width:1180};
  var portraitWanted = 0, portraitLive = false, portraitAngle = Math.PI;
  var portraitDrag = null;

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
    if (!office || typeof office !== 'object' || Array.isArray(office)) return null;
    return office;
  }
  function drawFoot() {
    if (!elStatus) return;
    elStatus.className = 'status' + (statusKind ? ' ' + statusKind : '');
    elStatus.textContent = status || 'Escape closes this. Escape again straight after opens Skyrim\'s own menu.';
  }

  /*
    THE LOOK IS THE K PANEL'S: its cards, rows and buttons, so the Office tab
    reads as the Office page did. No :hover and no transitions.
  */
  var CSS = [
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
  ].join('\n');

  // Theme rules for the three engine-backed panel editors.
  var PALETTE = [
    '#ts-menu .op-root{',
    '  --tw-veil:rgba(0,0,0,.6);',                    // the dim behind the window (ours)
    '  --tw-ground-deep:rgba(11,10,8,.96);',           // #0b1017, #11151b: the window and a select's open list
    '  --tw-shadow:rgba(0,0,0,.7);',                   // rgba(0,0,0,0.72), #000b
    '  --tw-text:#d9cfb4;',                            // #d8e3ef, #b9c8d8, #e9dfc7
    '  --tw-text-bright:#f6e9c8;',                     // #fff, #eaf2fa
    '  --tw-text-muted:rgba(217,207,180,.75);',        // #8fa6bd, #bfb49c
    '  --tw-text-dim:rgba(217,207,180,.6);',           // #6f8398, #a99f8a
    '  --tw-text-faint:rgba(217,207,180,.45);',        // #7b8b9b, #55677a
    '  --tw-mono:rgba(217,207,180,.8);',               // #9bb0c4
    '  --tw-accent:#e9d19b;',                          // #ffd68a, #d9ba78, #e9c98d
    '  --tw-accent-line:rgba(198,170,109,.55);',       // rgba(255,214,138,.35/.48), #c7a76a, #867044
    '  --tw-accent-soft:rgba(201,162,75,.14);',        // rgba(255,214,138,.07/.08/.1), #6a532555, #6a532544
    '  --tw-focus:#e9d19b;',                           // rgba(255,214,138,.5/.55)
    '  --tw-link:#e9d19b;',                            // #9ad4ff
    '  --tw-button-line:rgba(198,170,109,.55);',       // rgba(154,212,255,.25/.3)
    '  --tw-hover:rgba(198,170,109,.14);',             // rgba(154,212,255,.1)
    '  --tw-hover-soft:rgba(198,170,109,.08);',        // rgba(154,212,255,.06/.08)
    '  --tw-line:rgba(198,170,109,.22);',              // rgba(154,212,255,.18/.15), #8c775044
    '  --tw-line-soft:rgba(198,170,109,.14);',         // rgba(154,212,255,.12)
    '  --tw-line-faint:rgba(198,170,109,.08);',        // rgba(154,212,255,.07)
    '  --tw-card:rgba(0,0,0,.22);',                    // rgba(8,14,21,.35)
    '  --tw-field:rgba(0,0,0,.25);',                   // rgba(10,18,26,.7), #191a1de8, #191a1dd9
    '  --tw-field-strong:rgba(0,0,0,.45);',            // rgba(10,18,26,.88), #191a1d
    '  --tw-field-line:rgba(198,170,109,.42);',        // rgba(154,212,255,.2), #8c775055
    '  --tw-off:rgba(217,207,180,.35);',               // #55606c
    '  --tw-ok:#9fcf92;',                              // #66dd66, #8caa65
    '  --tw-ok-text:#9fcf92;',                         // #b8d794
    '  --tw-ok-soft:rgba(159,207,146,.08);',           // rgba(102,221,102,.08)
    '  --tw-bad:#e9a27a;',                             // #ff6666, #d18756
    '  --tw-bad-text:#f6c9b0;',                        // #f3b392
    '  --tw-bad-soft:rgba(233,162,122,.08);',          // rgba(255,102,102,.08)
    '}'
  ];
  var MECHANICS = [
    '.op-root{display:flex;flex-direction:column;gap:12px;height:100%;min-height:0;color:var(--tw-text);font-size:13px;}',
    '.op-root .op-tabs{display:flex;flex-wrap:wrap;align-items:center;gap:6px;border-bottom:1px solid var(--tw-line);padding-bottom:8px;}',
    '.op-root .op-tab{background:transparent;border:1px solid transparent;color:var(--tw-text-muted);padding:6px 14px;cursor:pointer;letter-spacing:0.08em;text-transform:uppercase;font-size:12px;}',
    '.op-root .op-tab:hover{color:var(--tw-text);}',
    '.op-root .op-tab.active{color:var(--tw-accent);border-color:var(--tw-accent-line);background:var(--tw-accent-soft);}',
    '.op-root .op-refresh{margin-left:auto;background:transparent;border:1px solid var(--tw-button-line);color:var(--tw-link);padding:5px 12px;cursor:pointer;font-size:12px;}',
    '.op-root .op-refresh:hover{background:var(--tw-hover);}',
    '.op-root .op-result{padding:8px 12px;border-left:3px solid;cursor:pointer;}',
    '.op-root .op-result.ok{border-color:var(--tw-ok);background:var(--tw-ok-soft);}',
    '.op-root .op-result.bad{border-color:var(--tw-bad);background:var(--tw-bad-soft);}',
    '.op-root .op-pane{flex:1;min-height:0;overflow:auto;}',
    '.op-root .op-split{display:grid;grid-template-columns:220px 1fr;gap:16px;overflow:hidden;}',
    '.op-root .op-list{display:flex;flex-direction:column;gap:2px;overflow:auto;border-right:1px solid var(--tw-line-soft);padding-right:8px;}',
    '.op-root .op-list-item{display:flex;align-items:center;gap:8px;background:transparent;border:none;border-left:2px solid transparent;color:var(--tw-text);padding:7px 10px;cursor:pointer;text-align:left;}',
    '.op-root .op-list-item:hover{background:var(--tw-hover-soft);}',
    '.op-root .op-list-item.active{border-left-color:var(--tw-accent);background:var(--tw-accent-soft);color:var(--tw-text-bright);}',
    '.op-root .op-list-name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
    '.op-root .op-list-meta{color:var(--tw-text-dim);font-size:12px;}',
    '.op-root .op-dot{width:7px;height:7px;border-radius:50%;flex:none;}',
    '.op-root .op-dot.on{background:var(--tw-ok);}',
    '.op-root .op-dot.off{background:var(--tw-off);}',
    '.op-root .op-new{background:var(--tw-hover-soft);border:1px dashed var(--tw-button-line);color:var(--tw-link);padding:7px;cursor:pointer;margin-bottom:6px;}',
    '.op-root .op-form{display:flex;flex-direction:column;gap:10px;overflow:auto;padding-right:6px;}',
    '.op-root .op-fields-grid{display:grid;grid-template-columns:repeat(2, minmax(230px, 1fr));gap:10px 18px;padding:14px;border:1px solid var(--tw-line-soft);background:var(--tw-card);}',
    '.op-root .op-field-wide{grid-column:1/-1;}',
    '.op-root .op-field{display:flex;align-items:center;gap:10px;}',
    '.op-root .op-field > span{flex:none;width:128px;color:var(--tw-text-muted);}',
    '.op-root .op-field input{flex:1;background:var(--tw-field);border:1px solid var(--tw-field-line);color:var(--tw-text-bright);padding:6px 9px;}',
    '.op-root .op-field input:focus{outline:none;border-color:var(--tw-focus);}',
    '.op-root .op-field input:disabled{color:var(--tw-text-faint);}',
    '.op-root .op-searchbar{display:flex;align-items:center;gap:8px;margin-bottom:8px;}',
    '.op-root .op-search{flex:1;min-width:0;background:var(--tw-field);border:1px solid var(--tw-field-line);color:var(--tw-text-bright);padding:6px 9px;font-size:12px;}',
    '.op-root .op-search::placeholder{color:var(--tw-text-faint);}',
    '.op-root .op-search:focus{outline:none;border-color:var(--tw-focus);}',
    '.op-root .op-clear{flex:none;background:none;border:none;color:var(--tw-text-muted);cursor:pointer;font-size:16px;line-height:1;padding:0 4px;}',
    '.op-root .op-clear:hover{color:var(--tw-bad);}',
    '.op-root .op-searchbar .op-hint{flex:none;white-space:nowrap;}',
    '.op-root .op-table{width:100%;border-collapse:collapse;}',
    '.op-root .op-table th{text-align:left;color:var(--tw-text-dim);font-weight:400;font-size:12px;text-transform:uppercase;letter-spacing:0.06em;padding:6px 8px;border-bottom:1px solid var(--tw-line);}',
    '.op-root .op-table td{padding:7px 8px;border-bottom:1px solid var(--tw-line-faint);vertical-align:middle;}',
    '.op-root .op-actions{display:flex;gap:5px;align-items:center;flex-wrap:wrap;}',
    '.op-root .op-custom-select{position:relative;z-index:1;min-width:150px;}',
    '.op-root .op-custom-select.open{z-index:80;}',
    '.op-root .op-select-trigger{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:29px;padding:4px 9px;background:var(--tw-field-strong);border:1px solid var(--tw-button-line);color:var(--tw-link);font-size:12px;cursor:pointer;}',
    '.op-root .op-select-trigger:hover{border-color:var(--tw-focus);color:var(--tw-accent);}',
    '.op-root .op-select-arrow{color:var(--tw-accent);}',
    '.op-root .op-select-options{position:absolute;top:calc(100% - 1px);right:0;left:0;z-index:90;max-height:210px;overflow-y:auto;border:1px solid var(--tw-accent-line);background:var(--tw-ground-deep);box-shadow:0 12px 28px var(--tw-shadow);}',
    '.op-root .op-select-options button{display:block;width:100%;padding:8px 10px;overflow:hidden;border:0;background:transparent;color:var(--tw-text);font-size:12px;text-align:left;text-overflow:ellipsis;white-space:nowrap;cursor:pointer;}',
    '.op-root .op-select-options button:hover,.op-root .op-select-options button.active{color:var(--tw-accent);background:var(--tw-accent-soft);}',
    '.op-root .op-mono{font-family:ui-monospace, Consolas, monospace;font-size:12px;color:var(--tw-mono);}',
    '.op-root .op-empty{color:var(--tw-text-dim);padding:10px 4px;}',
    '.op-root .op-hint{color:var(--tw-text-muted);font-size:12px;line-height:1.5;}',
    '.op-root .op-hint strong{color:var(--tw-accent);}',
    '.op-root .op-hint code{color:var(--tw-link);}',
    '.op-root .op-form-actions,.op-root .op-adder{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding-top:6px;}'
  ];
  var SELECT = [
    '.equipment-balance .op-custom-select,.crafting-editor .op-custom-select{position:relative;z-index:1;min-width:150px;max-width:100%;}',
    '.equipment-balance .op-custom-select.open,.crafting-editor .op-custom-select.open{z-index:80;}',
    '.equipment-balance .op-custom-select .op-select-trigger,.crafting-editor .op-custom-select .op-select-trigger{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:34px;box-sizing:border-box;padding:9px 10px;border:1px solid var(--tw-field-line);border-radius:4px;background:var(--tw-field-strong);color:var(--tw-text);font:inherit;cursor:pointer;text-align:left;}',
    '.equipment-balance .op-custom-select .op-select-trigger > span:first-child,.crafting-editor .op-custom-select .op-select-trigger > span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
    '.equipment-balance .op-custom-select .op-select-trigger:hover,.crafting-editor .op-custom-select .op-select-trigger:hover{border-color:var(--tw-accent-line);}',
    '.equipment-balance .op-custom-select .op-select-trigger:disabled,.crafting-editor .op-custom-select .op-select-trigger:disabled{opacity:.45;cursor:default;}',
    '.equipment-balance .op-custom-select .op-select-arrow,.crafting-editor .op-custom-select .op-select-arrow{flex-shrink:0;color:var(--tw-accent);}',
    '.equipment-balance .op-custom-select .op-select-options,.crafting-editor .op-custom-select .op-select-options{position:absolute;top:calc(100% - 1px);left:0;right:0;z-index:90;max-height:210px;overflow-y:auto;border:1px solid var(--tw-accent-line);background:var(--tw-ground-deep);box-shadow:0 12px 28px var(--tw-shadow);}',
    '.equipment-balance .op-custom-select .op-select-options button,.crafting-editor .op-custom-select .op-select-options button{display:block;width:100%;box-sizing:border-box;padding:9px 10px;border:0;border-radius:0;background:transparent;color:var(--tw-text);font:inherit;text-align:left;overflow-wrap:anywhere;cursor:pointer;}',
    '.equipment-balance .op-custom-select .op-select-options button:hover,.equipment-balance .op-custom-select .op-select-options button.active,' +
      '.crafting-editor .op-custom-select .op-select-options button:hover,.crafting-editor .op-custom-select .op-select-options button.active{color:var(--tw-accent);background:var(--tw-accent-soft);}'
  ];
  var CRAFTING = [
    '.crafting-editor{grid-column:1/-1;min-width:0;color:var(--tw-text);}',
    '.crafting-editor p{line-height:1.5;color:var(--tw-text-muted);}',
    '.crafting-editor button,.crafting-editor input,.crafting-editor select{font:inherit;color:inherit;background:var(--tw-field);border:1px solid var(--tw-field-line);padding:9px;border-radius:4px;max-width:100%;}',
    '.crafting-editor button{cursor:pointer;}',
    '.crafting-editor button:hover{border-color:var(--tw-accent-line);}',
    '.crafting-editor button:disabled{opacity:.45;cursor:default;}',
    '.crafting-editor .ce-tabs,.crafting-editor .ce-filters,.crafting-editor .ce-actions{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:14px 0;}',
    '.crafting-editor .ce-tabs [aria-selected=true],.crafting-editor .selected{background:var(--tw-accent-soft);border-color:var(--tw-accent-line);}',
    '.crafting-editor .ce-filters > input{flex:1;min-width:180px;}',
    '.crafting-editor .ce-filters > .op-custom-select{flex:0 1 250px;}',
    '.crafting-editor .ce-ingredient > .op-custom-select{flex:1;min-width:0;}',
    '.crafting-editor .ce-layout{display:grid;grid-template-columns:minmax(220px, .8fr) minmax(340px, 1.5fr);gap:20px;}',
    '.crafting-editor .ce-list,.crafting-editor .ce-editor{max-height:55vh;overflow-y:auto;}',
    '.crafting-editor .ce-list > button{display:block;width:100%;text-align:left;margin:5px 0;}',
    '.crafting-editor small{display:block;overflow-wrap:anywhere;color:var(--tw-text-dim);margin-top:5px;}',
    '.crafting-editor .ce-editor{padding:18px;border:1px solid var(--tw-field-line);border-radius:4px;}',
    '.crafting-editor h3{margin-top:0;}',
    '.crafting-editor h4{margin:18px 0 9px;color:var(--tw-accent);font-weight:500;}',
    '.crafting-editor fieldset{border:0;padding:0;margin:0;min-width:0;}',
    '.crafting-editor .ce-ingredient{display:flex;gap:7px;align-items:center;margin:7px 0;}',
    '.crafting-editor .ce-ingredient > button:first-child,.crafting-editor .ce-ingredient > select{flex:1;text-align:left;min-width:0;overflow-wrap:anywhere;}',
    '.crafting-editor .ce-ingredient > input{width:85px;}',
    '.crafting-editor label > input[type=number],.crafting-editor label > select{display:block;margin-top:7px;}',
    '.crafting-editor .ce-compare{margin-top:18px;padding:0 12px;border:1px solid var(--tw-line);overflow-wrap:anywhere;}',
    '.crafting-editor .ce-picker{padding:12px;border:1px solid var(--tw-accent-line);margin-top:14px;}',
    '.crafting-editor .ce-picker > div{max-height:230px;overflow-y:auto;}',
    '.crafting-editor .ce-picker > div > button{display:block;width:100%;text-align:left;margin-top:5px;}',
    '.crafting-editor .ce-error,.crafting-editor .ce-success{padding:12px;margin:12px 0;border:1px solid var(--tw-bad);color:var(--tw-bad-text);}',
    '.crafting-editor .ce-success{border-color:var(--tw-ok);color:var(--tw-ok-text);}',
    '.crafting-editor details{margin-top:15px;}',
    '.crafting-editor details summary{cursor:pointer;}',
    '@media (max-width: 1050px){.crafting-editor .ce-layout{grid-template-columns:1fr;}}'
  ];
  var EQUIPMENT = [
    '.equipment-balance{color:var(--tw-text);}',
    '.equipment-balance p{line-height:1.6;color:var(--tw-text-muted);}',
    '.equipment-balance button,.equipment-balance input,.equipment-balance select{font:inherit;color:inherit;background:var(--tw-field);border:1px solid var(--tw-line);padding:10px;border-radius:4px;}',
    '.equipment-balance button{cursor:pointer;}',
    '.equipment-balance button:hover{border-color:var(--tw-accent-line);}',
    '.equipment-balance button:disabled{opacity:.45;cursor:default;}',
    '.equipment-balance .eb-filters{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:18px 0;}',
    '.equipment-balance .eb-filters > input{flex:1;min-width:220px;}',
    '.equipment-balance .eb-filters > .op-custom-select{flex:0 1 250px;}',
    '.equipment-balance .eb-layout{display:grid;grid-template-columns:minmax(250px, 1fr) minmax(260px, 1fr);gap:22px;}',
    '.equipment-balance .eb-list{max-height:54vh;overflow:auto;}',
    '.equipment-balance .eb-list > button{display:grid;grid-template-columns:1fr auto;gap:5px 12px;width:100%;text-align:left;margin-bottom:5px;}',
    '.equipment-balance .eb-list > button strong{font-weight:500;}',
    '.equipment-balance .eb-list > button small{grid-column:1;color:var(--tw-text-dim);overflow-wrap:anywhere;}',
    '.equipment-balance .eb-list > button span{grid-column:2;grid-row:1/3;align-self:center;color:var(--tw-accent);}',
    '.equipment-balance .eb-list > button.selected{background:var(--tw-accent-soft);border-color:var(--tw-accent-line);}',
    '.equipment-balance .eb-list-header{padding:8px 0;color:var(--tw-text-dim);}',
    '.equipment-balance .eb-editor{padding:20px;border:1px solid var(--tw-line);border-radius:4px;align-self:start;}',
    '.equipment-balance .eb-editor h3{margin-top:0;}',
    '.equipment-balance .eb-editor code{overflow-wrap:anywhere;color:var(--tw-text-dim);}',
    '.equipment-balance .eb-editor label{display:block;margin-bottom:8px;}',
    '.equipment-balance .eb-editor input{width:100%;box-sizing:border-box;}',
    '.equipment-balance .eb-editor dl{display:grid;grid-template-columns:1fr auto;gap:12px;}',
    '.equipment-balance .eb-editor dd{color:var(--tw-accent);}',
    '.equipment-balance .eb-actions,.equipment-balance .eb-pages{display:flex;gap:10px;align-items:center;margin-top:16px;flex-wrap:wrap;}',
    '.equipment-balance .eb-error,.equipment-balance .eb-success{margin:12px 0;padding:12px;border:1px solid var(--tw-bad);color:var(--tw-bad-text);}',
    '.equipment-balance .eb-success{border-color:var(--tw-ok);color:var(--tw-ok-text);}',
    '@media (max-width: 1000px){.equipment-balance .eb-layout{grid-template-columns:1fr;}}'
  ];

  function build() {
    if (root) { return; }
    var style = document.createElement('style');
    style.textContent = CSS + '\n' + PALETTE.concat(MECHANICS, SELECT, CRAFTING, EQUIPMENT).join('\n');
    document.head.appendChild(style);
    root = el('div');
    root.id = ID;
    applyLook();
    var panel = el('div', 'panel');
    heading = el('h2', '', 'Thornswood');
    headingWho = el('span', 'menu-who');
    heading.appendChild(headingWho);
    var search = el('span','tab-search');
    searchBox = document.createElement('input'); searchBox.type = 'search'; searchBox.placeholder = 'Find a tab';
    searchBox.setAttribute('aria-label','Find a tab');
    searchResults = el('span','tab-search-results');
    search.appendChild(searchBox); search.appendChild(searchResults); heading.appendChild(search);
    inboxButton=el('button','menu-inbox','Inbox'); inboxButton.setAttribute('aria-label','Inbox');
    inboxButton.onclick=function () { if (tabOf('inbox')) choose('inbox'); };
    heading.appendChild(inboxButton);
    searchBox.oninput = drawSearch;
    searchBox.onkeydown = function (ev) {
      if (ev.key === 'Escape' && searchBox.value) {
        ev.preventDefault(); searchBox.value = ''; drawSearch();
      } else if (ev.key === 'Enter' && searchResults.firstElementChild) {
        ev.preventDefault(); searchResults.firstElementChild.click();
      }
    };
    panel.appendChild(heading);
    groupsNav = el('div', 'group-nav'); groupsNav.setAttribute('role', 'tablist'); groupsNav.setAttribute('aria-label', 'Menu groups');
    sectionsNav = el('div', 'section-nav'); sectionsNav.setAttribute('role', 'tablist'); sectionsNav.setAttribute('aria-label', 'Menu sections');
    panel.appendChild(groupsNav); panel.appendChild(sectionsNav);
    elNav = el('div', 'nav');
    elNav.setAttribute('role', 'tablist');
    elBody = el('div', 'body');
    var foot = el('div', 'foot');
    elStatus = el('div', 'status');
    elStatus.setAttribute('role', 'status');
    var skyrim = el('button', 'tsbtn', 'Skyrim\'s menu');
    skyrim.onclick = function () { requestClose('skyrim'); };
    var shut = el('button', 'tsbtn', 'Close');
    shut.onclick = function () { requestClose(''); };
    foot.appendChild(elStatus); foot.appendChild(skyrim); foot.appendChild(shut);
    panel.appendChild(elNav); panel.appendChild(elBody); panel.appendChild(foot);
    root.appendChild(panel);
    document.body.appendChild(root);
    root.addEventListener('click', function (e) { if (e.target === root) { requestClose(''); } });
  }

  /* The tabs this person has: the Office tab when the K view carries one, then the server's. */
  function tabs() {
    var out = [];
    if (character && !character.creating) {
      var skills = window.thornswoodSkills;
      var available = skills && skills.escSections ? skills.escSections() : [];
      function add(key, label, group, section, source, sub) {
        out.push({key:key,label:label,group:group,section:section,source:source,sub:sub,ready:true});
      }
      if (available.indexOf('start') >= 0) add('start','First steps','You','You','skills','start');
      if (character.identity) add('identity','Character','You','You','identity','');
      if (character.records) add('records','Records','You','You','records','');
      if(character.purse)add('purse','Purse','You','You','purse','');
      var skillTabs = [['profession','Profession','Skills'],['class','Class','Skills'],['tree','Skill tree','Skills'],['spells','Spells','Skills'],['recipes','Recipes','Skills'],['staff','Staff spells','Skills'],['college','College','Skills'],['alchemy','Alchemy journal','Skills'],['body','Needs','Body'],['apprentice','Masters','Work and land'],['contracts','Contracts','Work and land'],['property','Claims','Work and land']];
      skillTabs.forEach(function (r) { if (available.indexOf(r[0]) >= 0) add('skill-' + r[0],r[1],'You',r[2],'skills',r[0]); });
      if (Array.isArray(character.health)) add('health','Health','You','Body','health','');
      if (available.indexOf('hairdye') >= 0) add('skill-hairdye','Hair dye','You','Body','skills','hairdye');
      if (window.thornswoodParty) { add('online','Online','People','People','party','online'); add('party','Party','People','People','party','party'); add('friends','Friends','People','People','party','friends'); add('inbox','Inbox','People','People','party','inbox'); }
      add('events','Events','People','People','events','');
      if(character.dungeonStaff&&window.thornswoodDungeons)add('staff-dungeons','Dungeons','Staff','World','dungeons','');
      if(events&&events.staff)add('staff-events','Events','Staff','World','staff-events','');
      if (window.thornswoodJournal) {
        var journalSections = window.thornswoodJournal.escSections ? window.thornswoodJournal.escSections() : ['journal'];
        add('journal','Journal','People','People','journal','journal');
        if (character.activeQuests) add('quests','Quests','People','People','quests','');
        if (journalSections.indexOf('boards') >= 0) add('boards','Boards','People','People','journal','boards');
        if (journalSections.indexOf('books') >= 0) add('books','Books and ledgers','Office','Office','journal','books');
      }
      if (window.thornswoodHelp) add('help','Help','Help','Help','help','');
      if (available.indexOf('guides') >= 0) add('skill-guides','Guides','Help','Help','skills','guides');
      if (window.thornswoodSettings) add('settings','Settings','Help','Help','settings','');
      if(character.staffWorld){[['time','Time and weather'],['economy','Economy'],['spawns','Spawns'],['announcements','Announcements'],['patrols','Patrols'],['events','Events']].forEach(function(row){add('staff-'+row[0],row[1],'Staff','World','staff-world',row[0]);});}
      if(character.staffWorldRules===undefined?character.staffWorld:character.staffWorldRules)add('staff-npcs','World NPCs','Staff','Rules','staff-world','npcs');
      if (character.contracts && Array.isArray(character.contracts.all)) add('staff-contracts','Contracts','Staff','People','contracts','');
      if (window.thornswoodParty && window.thornswoodParty.staffOnline && window.thornswoodParty.staffOnline()) {
        add('staff-online','Online','Staff','People','party','staff-online');
      }
    }
    var o = officePage();
    if (o) {
      var hasOffice = !o.staff || ['jarls','toHold','clash','stewardOf','courtOf','guardOf'].some(function (k) {
        return Array.isArray(o[k]) && o[k].length > 0;
      });
      if (!(character && !character.creating) || hasOffice) {
        out.push({ key: 'office', label: 'Office', group:'Office',section:'Office', ready: true });
      }
      if (character && !character.creating && o.staff) {
        [['door','Claims','People'],['craft','Progression','People'],['down','Death','Rules'],
         ['company','Company terms','World'],['world','World move','World'],['ships','Ships','World'],
         ['carts','Carriages','World'],['staffBoards','Notice boards','World'],['quests','Quests','Rules']].forEach(function (r) {
          if (o[r[0]] || (r[0] === 'door' && o.claimsStaff!==false)) out.push({key:'staff-' + r[0],label:r[1],group:'Staff',section:r[2],officeTool:r[0],ready:true});
        });
      }
    }
    var vt = view && Array.isArray(view.tabs) ? view.tabs : [];
    vt.forEach(function (t) { if (t && typeof t.key === 'string') out.push(Object.assign({},t,{ label:t.key==='exhaustion'&&character&&!character.creating?'Needs':t.label,group:'Staff',section:t.key==='fee-rules'?'Economy':(t.key==='server-health'||t.key==='roles')?'Server':t.key==='staff-restart'?'World':(t.key==='staff-record'||t.key==='staff-reports'||t.key==='staff-trade-log')?'People':'Rules' })); });
    return out;
  }
  /* The Office tab's line under its name, as the K panel's row had it: the first office held names it (#2551). */
  function officeSummary() {
    var ov = officePage() || {};
    var first = function (list) { return (Array.isArray(list) && list.length) ? String(list[0].where || list[0].hold) : ''; };
    if (first(ov.jarls)) return 'Jarl of ' + first(ov.jarls);
    if (first(ov.clash)) return 'Jarl of ' + first(ov.clash) + ', held twice';
    if (first(ov.stewardOf)) return 'Steward of ' + first(ov.stewardOf);
    if (first(ov.courtOf)) return first(ov.courtOf) + ' Court';
    if (first(ov.guardOf)) return 'Guard of ' + first(ov.guardOf);
    if (Array.isArray(ov.toHold) && ov.toHold.length) return String(ov.toHold[0].role) + ', not held here';
    // Staff hold no office, and settle any building as staff (#2551).
    if (ov.staff) return 'staff, at any door';
    return 'an office';
  }
  function tabOf(key) {
    var list = tabs();
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  }
  function sayHas() {
    var list = tabs();
    var has = list.length > 0;
    var keys = character && !character.creating ? list.map(function (t) { return t.key; }).join(',') : '';
    if (keys !== lastTabKeys) { lastTabKeys = keys; tell('tabs ' + keys); }
    if (has !== hadTabs) { hadTabs = has; tell('has ' + (has ? 1 : 0)); }
    if (!has && shown) close('');
  }

  // ------------------------------------------------------------ settings --
  function fmt(n) { n = Number(n); return isFinite(n) ? String(Math.round(n * 1000) / 1000) : ''; }
  function playerBaseView() {
    var page = view && view.playerBase;
    if (!page) return;
    if (view.said) elBody.appendChild(el('div','said'+(view.ok===false?' no':''),view.said));
    if (page.error) elBody.appendChild(el('div','said no',page.error));
    var mine = typed['player-base'] || (typed['player-base'] = {});
    if (basePendingRevision !== null && page.revision > basePendingRevision && view.ok !== false) {
      typed['player-base'] = mine = {};
      baseDraftRevision = basePendingRevision = null;
    } else if (view.ok === false || basePendingAt && Date.now() - basePendingAt > 15000) basePendingRevision = null;
    if (!Object.keys(mine).length) baseDraftRevision = null;
    var stale = baseDraftRevision !== null && baseDraftRevision !== page.revision;
    var selected = page.races.find(r => r.desc === baseScope);
    if (baseScope !== '*' && !selected) baseScope = '*';
    var layout = el('div','role-layout'), editor = el('div'), summary = el('div');
    var controls = el('div','row');
    var scope = el('select'); scope.setAttribute('aria-label','Player base scope');
    [['*','All races']].concat(page.races.map(r => [r.desc,r.name])).forEach(function (pair) {
      var option=el('option','',pair[1]);option.value=pair[0];scope.appendChild(option);
    });
    scope.value=baseScope;scope.onchange=function(){baseScope=scope.value;draw(true);};
    controls.appendChild(scope);
    var statusEl=el('span','dim');
    var refresh=el('button','tsbtn','Refresh'), undo=el('button','tsbtn','Undo'), reset=el('button','tsbtn','Reset'), save=el('button','tsbtn primary','Save');
    refresh.onclick=function(){basePendingRevision=null;net('/menustaff view');};
    undo.onclick=function(){typed['player-base']={};baseDraftRevision=basePendingRevision=null;draw(true);};
    var stored=baseScope==='*'?page.global:selected.overrides;
    function update(){
      var count=Object.keys(mine).length;
      statusEl.textContent=stale?'Settings changed. Undo to reload.':count?count+' unsaved':'Saved';
      save.disabled=!count||stale||!!page.error||basePendingRevision!==null;
      undo.disabled=!count||basePendingRevision!==null;
      reset.disabled=stale||!!page.error||basePendingRevision!==null;
    }
    function change(field, value) {
      if(baseDraftRevision===null)baseDraftRevision=page.revision;
      var id=JSON.stringify([baseScope,field]), prior=own(stored,field)?stored[field]:null;
      if(prior===value)delete mine[id];else mine[id]=value;
      if(!Object.keys(mine).length)baseDraftRevision=null;
      update();
    }
    reset.onclick=function(){page.fields.forEach(f=>change(f.key,null));draw(true);};
    save.onclick=function(){
      var edits=Object.keys(mine).map(function(id){return JSON.parse(id).concat([mine[id]]);});
      if(edits.some(function(edit){var f=page.fields.find(x=>x.key===edit[1]);return !f||edit[2]!==null&&(!Number.isFinite(edit[2])||edit[2]<f.min||edit[2]>f.max);})) {
        status='Check the base values before saving.';statusKind='no';drawFoot();return;
      }
      var line='/menustaff playerbase '+baseDraftRevision+' '+encodeURIComponent(JSON.stringify(edits));
      if(line.length>8000){status='Save fewer changes at a time.';statusKind='no';drawFoot();return;}
      if(net(line)){basePendingRevision=baseDraftRevision;basePendingAt=Date.now();draw(true);}
      else {status='Could not send the settings.';statusKind='no';drawFoot();}
    };
    [statusEl,refresh,undo,reset,save].forEach(b=>controls.appendChild(b));editor.appendChild(controls);
    var table=el('table'), header=el('tr');['Value','Today','Set it to'].forEach(t=>header.appendChild(el('th','',t)));table.appendChild(header);
    page.fields.forEach(function(field){
      var row=el('tr'), id=JSON.stringify([baseScope,field.key]);
      var raw=own(mine,id)?mine[id]:(own(stored,field.key)?stored[field.key]:null);
      row.appendChild(el('td','',field.label));
      row.appendChild(el('td','dim',baseScope==='*'?(own(page.global,field.key)?fmt(page.global[field.key]):'Race default'):(selected.value[field.key]===null?'Game default':fmt(selected.value[field.key]))));
      var cell=el('td'), input=el('input');input.type='number';input.step='any';input.min=String(field.min);input.max=String(field.max);
      input.setAttribute('aria-label',field.label);input.placeholder='Default';input.value=raw===null?'':String(raw);
      input.disabled=stale||!!page.error||basePendingRevision!==null;
      input.oninput=function(){change(field.key,input.validity&&input.validity.badInput?'invalid':input.value===''?null:Number(input.value));};
      cell.appendChild(input);row.appendChild(cell);table.appendChild(row);
    });
    [['carryWeight','Carry weight'],['speedMult','Move speed']].filter(r=>!page.fields.some(f=>f.key===r[0])).forEach(function(r){var row=el('tr');row.appendChild(el('td','',r[1]));row.appendChild(el('td','dim','Game default'));row.appendChild(el('td','dim','Engine work'));table.appendChild(row);});
    editor.appendChild(table);update();layout.appendChild(editor);
    if(selected&&baseScope!=='*'){
      var original=el('table'), h=el('tr');h.appendChild(el('th','','Race defaults'));h.appendChild(el('th','','Value'));original.appendChild(h);
      page.fields.forEach(function(f){var row=el('tr');row.appendChild(el('td','',f.label));row.appendChild(el('td','',(selected.original[f.key]===null?'Game default':fmt(selected.original[f.key]))));original.appendChild(row);});summary.appendChild(original);
    }
    layout.appendChild(summary);elBody.appendChild(layout);
  }

  var restartMinutes='10', restartReason='';
  function restartView() {
    var page=view&&view.restart;if(!page)return;
    var card=el('div','card');card.appendChild(el('div','name','Dev restart'));
    if(view.said)card.appendChild(el('div','said'+(view.ok===false?' no':''),view.said));
    if(page.receipt){officeRow(card,'Status',String(page.receipt.state||''),[]);card.appendChild(el('div','desc',String(page.receipt.message||'')));}
    if(!page.ready)card.appendChild(el('div','said no','Box unavailable'));
    var minutes=el('input'),reason=el('input');minutes.type='number';minutes.min='1';minutes.max='30';minutes.value=restartMinutes;minutes.setAttribute('aria-label','Restart minutes');minutes.oninput=function(){restartMinutes=minutes.value;};
    reason.value=restartReason;reason.maxLength=100;reason.setAttribute('aria-label','Restart reason');reason.oninput=function(){restartReason=reason.value;};
    var active=page.receipt&&['queued','countdown','restarting'].indexOf(page.receipt.state)>=0;
    var count=el('button','tsbtn primary','Count down');count.disabled=!page.ready||!!active;
    count.onclick=function(){var n=Number(restartMinutes),why=restartReason.trim();if(!Number.isInteger(n)||n<1||n>30||!why){status='Enter minutes and a reason.';drawFoot();return;}confirmChoice('Restart Dev in '+n+' minutes?', 'The box will verify and announce the restart.',function(){net('/menustaff restartdev '+n*60+' '+encodeURIComponent(why));restartReason='';});};
    var refresh=el('button','tsbtn','Refresh');refresh.onclick=function(){net('/menustaff view');};
    officeRow(card,'Minutes','',[minutes]);officeRow(card,'Reason','',[reason]);officeRow(card,'','',[refresh,count]);elBody.appendChild(card);
  }
  function rolesView() {
    var page=view&&view.roles;
    if(!page)return;
    if(view.said)elBody.appendChild(el('div','said'+(view.ok===false?' no':''),view.said));
    if(page.error)elBody.appendChild(el('div','said no',page.error));
    var mine=typed.roles||(typed.roles={});
    if(rolePendingRevision!==null&&page.revision>rolePendingRevision&&view.ok!==false){
      typed.roles=mine={};rolePendingRevision=roleDraftRevision=null;
    }else if(view.ok===false||rolePendingAt&&Date.now()-rolePendingAt>15000){rolePendingRevision=null;}
    var stale=roleDraftRevision!==null&&roleDraftRevision!==page.revision;
    var row=el('div','row'), count=Object.keys(mine).length;
    var save=el('button','tsbtn primary','Save'), undo=el('button','tsbtn','Undo');
    var reset=el('button','tsbtn','Reset to defaults'), refresh=el('button','tsbtn','Refresh');
    save.disabled=!count||stale||!!page.error||rolePendingRevision!==null;
    undo.disabled=!count||rolePendingRevision!==null;
    reset.disabled=!!page.error||rolePendingRevision!==null;
    refresh.onclick=function(){rolePendingRevision=null;net('/menustaff view');};
    function change(role,key,value){
      if(roleDraftRevision===null)roleDraftRevision=page.revision;
      var id=JSON.stringify([role,key]);
      var previous=own(page.overrides[role],key)?page.overrides[role][key]:null;
      if(previous===value)delete mine[id];else mine[id]=value;
      if(!Object.keys(mine).length)roleDraftRevision=null;
    }
    undo.onclick=function(){typed.roles={};roleDraftRevision=rolePendingRevision=null;draw(true);};
    reset.onclick=function(){
      page.roles.filter(function(r){return !r.council;}).forEach(function(r){
        page.fields.forEach(function(f){change(r.name,f.key,null);});
      });
      draw(true);
    };
    save.onclick=function(){
      var edits=Object.keys(mine).map(function(id){return JSON.parse(id).concat([mine[id]]);});
      var line='/menustaff roles '+roleDraftRevision+' '+encodeURIComponent(JSON.stringify(edits));
      if(line.length>8000){status='Save fewer changes at a time.';statusKind='no';drawFoot();return;}
      if(net(line)){rolePendingRevision=roleDraftRevision;rolePendingAt=Date.now();draw(true);}
      else {status='Could not send permissions. Try again.';statusKind='no';drawFoot();}
    };
    row.appendChild(el('span','dim',stale?'Permissions changed. Undo to reload.':count?count+' unsaved':'Saved'));
    row.appendChild(undo);row.appendChild(refresh);row.appendChild(save);row.appendChild(reset);
    if(page.canCopy){
      var waiting=page.copy&&page.copy.state==='waiting';
      var copy=el('button','tsbtn',waiting?'Check copy':'Copy to Main');
      copy.disabled=!!count||stale||!!page.error||rolePendingRevision!==null;
      copy.onclick=function(){
        if(waiting){net('/menustaff rolecopy status');return;}
        confirmChoice('Copy to Main','Copy the saved Dev role permissions to Main? This changes Main staff access.',function(){net('/menustaff rolecopy '+page.revision);});
      };
      row.appendChild(copy);
    }

    elBody.appendChild(row);
    var layout=el('div','role-layout'), box=el('div');box.style.overflowX='auto';
    var table=el('table','role-grid');table.setAttribute('aria-label','Staff role permissions');
    var header=el('tr');header.appendChild(el('th','','Permission'));
    page.roles.forEach(function(r){header.appendChild(el('th','',r.name));});table.appendChild(header);
    page.fields.forEach(function(f){
      var tr=el('tr');tr.appendChild(el('th','',f.label));
      page.roles.forEach(function(r){
        var td=el('td'), id=JSON.stringify([r.name,f.key]);
        if(r.council){td.appendChild(el('span','role-always','always'));tr.appendChild(td);return;}
        var stored=own(page.overrides[r.name],f.key)?page.overrides[r.name][f.key]:null;
        var v=own(mine,id)?mine[id]:stored;
        var allowed=v===null?page.defaults[r.name][f.key]:v;
        var button=el('button','role-cell'+(allowed?' allowed':'')+(own(mine,id)?' changed':''),allowed?'yes':'no');
        button.setAttribute('aria-label',r.name+' — '+f.label);
        button.setAttribute('aria-pressed',String(allowed));
        button.title=(v===null?'Default: ':'Override: ')+(allowed?'allowed':'denied');
        button.disabled=stale||!!page.error||rolePendingRevision!==null;
        button.onclick=function(){change(r.name,f.key,!allowed);draw(true);};
        td.appendChild(button);tr.appendChild(td);
      });
      table.appendChild(tr);
    });
    box.appendChild(table);layout.appendChild(box);
    var ranks=el('div'), ranking=el('table','role-ranks');
    ranks.appendChild(el('div','name','Discord roles to ranks'));
    var head=el('tr');head.appendChild(el('th','','Discord role'));head.appendChild(el('th','','Rank'));ranking.appendChild(head);
    page.roles.forEach(function(role){
      var line=el('tr');line.appendChild(el('td','',role.name));line.appendChild(el('td','',role.council?'Council':cap(role.tier)));ranking.appendChild(line);
    });
    ranks.appendChild(ranking);layout.appendChild(ranks);elBody.appendChild(layout);
  }
  var combatDraftRevision = null;
  function combatRulesView() {
    var page=view&&view.combatRules;
    if(!page)return;
    var subnav=ruleSubnav('combat-rules');if(subnav)elBody.appendChild(subnav);
    if(view.said)elBody.appendChild(el('div','said'+(view.ok===false?' no':''),view.said));
    if(page.error)elBody.appendChild(el('div','said no',page.error));
    var mine=typed['combat-rules']||(typed['combat-rules']={});
    var stale=combatDraftRevision!==null&&combatDraftRevision!==page.revision;
    var table=el('table'), head=el('tr');['Whole server','Percent','Default'].forEach(function(t){head.appendChild(el('th','',t));});table.appendChild(head);
    var save=el('button','tsbtn primary','Save'), undo=el('button','tsbtn','Undo'),reset=el('button','tsbtn','Reset');
    var dirty=el('span','dim','');
    function changed(){var count=Object.keys(mine).length;dirty.textContent=stale?'Settings changed. Undo to reload.':count?count+' unsaved':'Saved';save.disabled=!count||stale||!!page.error;}
    page.fields.forEach(function(f){
      var row=el('tr');row.appendChild(el('td','',f.label));var cell=el('td'),input=el('input');
      input.type='number';input.min='0';input.max='1000';input.step='0.1';input.value=own(mine,f.key)?mine[f.key]:String(f.value);
      input.setAttribute('aria-label',f.label+', percent');input.disabled=stale||!!page.error;
      input.oninput=function(){if(combatDraftRevision===null)combatDraftRevision=page.revision;if(input.value===String(f.value))delete mine[f.key];else mine[f.key]=input.value;if(!Object.keys(mine).length)combatDraftRevision=null;changed();};
      cell.appendChild(input);row.appendChild(cell);row.appendChild(el('td','dim',String(f.def)));table.appendChild(row);
    });
    elBody.appendChild(table);
    undo.onclick=function(){typed['combat-rules']={};combatDraftRevision=null;draw(true);};
    reset.disabled=stale||!!page.error;
    reset.onclick=function(){combatDraftRevision=page.revision;page.fields.forEach(function(f){if(f.value!==f.def)mine[f.key]=String(f.def);else delete mine[f.key];});draw(true);};
    save.onclick=function(){
      var edits={};for(var k of Object.keys(mine)){var n=Number(mine[k]);if(!String(mine[k]).trim()||!Number.isFinite(n)||n<0||n>1000){status='Enter a percentage between 0 and 1000.';drawFoot();return;}edits[k]=n;}
      if(net('/menustaff combatrules '+combatDraftRevision+' '+encodeURIComponent(JSON.stringify(edits)))){typed['combat-rules']={};combatDraftRevision=null;draw(true);}
    };
    var row=el('div','row');[dirty,undo,reset,save].forEach(function(b){row.appendChild(b);});elBody.appendChild(row);changed();
  }
  function feeRulesView(){
    var data=view&&view.feeRules;if(!data)return;
    if(view.said)elBody.appendChild(el('div','said'+(view.ok===false?' no':''),view.said));
    if(feePending&&view.at>feePending.at&&view.said){if(view.ok!==false&&view.said==='Saved.'&&typed['fee-rules'])delete typed['fee-rules'][feePending.id];feePending=null;}
    var feesDraft=typed['fee-rules']||(typed['fee-rules']={});
    var actions=el('div','row'),undo=el('button','tsbtn','Undo'),refresh=el('button','tsbtn','Refresh');
    undo.onclick=function(){typed['fee-rules']={};feePending=null;draw(true);};refresh.onclick=function(){net('/menustaff view');};
    actions.appendChild(el('span','dim',Object.keys(feesDraft).length?Object.keys(feesDraft).length+' unsaved':'Saved'));actions.appendChild(undo);actions.appendChild(refresh);elBody.appendChild(actions);
    var fares=el('table'),heads=el('tr');['Fare','Gold','Deleted %','Leaving court %','Receiving court %',''].forEach(t=>heads.appendChild(el('th','',t)));fares.appendChild(heads);
    var names={within:'Carriage, same hold',between:'Carriage, another hold',ferry:'Ferry',crossing:'Solstheim crossing'};
    function number(row,value,label,min,max,onChange){var td=el('td'),input=el('input');input.type='number';input.step='1';input.min=String(min);input.max=String(max);input.value=String(value);input.setAttribute('aria-label',label);input.oninput=onChange;td.appendChild(input);row.appendChild(td);return input;}
    function sendFee(change,id){if(feePending)return;if(net('/menustaff fees '+encodeURIComponent(JSON.stringify(change)))){feePending={id:id,at:view.at};}else{status='Could not send the change.';statusKind='no';drawFoot();}}
    (data.fares||[]).forEach(function(r){
      var tr=el('tr');tr.appendChild(el('td','',names[r.key]||r.key));
      var expected=[r.amount].concat(r.shares),id=JSON.stringify(['fare',r.key]),draft=typed['fee-rules']||(typed['fee-rules']={});
      if(view.ok!==false&&draft[id]&&JSON.stringify(draft[id].expected)!==JSON.stringify(expected))delete draft[id];
      var saved=draft[id]?draft[id].values:expected, inputs=[];
      function changed(){draft[id]={expected:expected,values:inputs.map(b=>b.value)};}
      inputs.push(number(tr,saved[0],r.key+' gold',1,1000000,changed));
      ['deleted','leaving','receiving'].forEach((k,i)=>inputs.push(number(tr,saved[i+1],r.key+' '+k,0,100,changed)));
      var td=el('td'),save=el('button','tsbtn','Save');save.onclick=function(){var values=inputs.map(b=>b.value.trim()===''?NaN:Number(b.value));if(values.some(v=>!Number.isSafeInteger(v))||values[0]<1||values[0]>1000000||values.slice(1).some(v=>v<0||v>100)||values.slice(1).reduce((a,b)=>a+b,0)!==100){status='Check the fare and shares total 100%.';statusKind='no';drawFoot();return;}sendFee(['fare',r.key,expected,values[0],values.slice(1)],id);};td.appendChild(save);tr.appendChild(td);fares.appendChild(tr);
    });
    elBody.appendChild(el('h3','','Rides'));elBody.appendChild(fares);
    var boards=data.boards||[];if(!boards.length)return;
    if(!boards.some(h=>h.hold===feeHold))feeHold=boards[0].hold;
    var selector=el('select');selector.setAttribute('aria-label','Board hold');boards.forEach(h=>{var option=el('option','',h.name);option.value=h.hold;selector.appendChild(option);});selector.value=feeHold;selector.onchange=function(){feeHold=selector.value;draw(true);};
    elBody.appendChild(el('h3','','Notice board'));elBody.appendChild(selector);
    var table=el('table'),head=el('tr');['Fee','Gold','Deleted %','Court %',''].forEach(t=>head.appendChild(el('th','',t)));table.appendChild(head);
    var hold=boards.find(h=>h.hold===feeHold);hold.rows.forEach(function(row){
      var tr=el('tr');tr.appendChild(el('td','',cap(row.kind)));var draft=typed['fee-rules']||(typed['fee-rules']={}),id=JSON.stringify(['board',hold.hold,row.kind]),expected=[row.amount,row.deleted];
      if(view.ok!==false&&draft[id]&&JSON.stringify(draft[id].expected)!==JSON.stringify(expected))delete draft[id];
      var values=draft[id]?draft[id].values:expected;
      var gold,deleted,court=el('td','',String(100-Number(values[1])));
      function update(){draft[id]={expected:expected,values:[gold.value,deleted.value]};court.textContent=String(100-Number(deleted.value));}
      gold=number(tr,values[0],row.kind+' fee',0,1000000,update);deleted=number(tr,values[1],row.kind+' deleted share',0,100,update);tr.appendChild(court);
      var cell=el('td'),save=el('button','tsbtn','Save');save.onclick=function(){var n=gold.value.trim()===''?NaN:Number(gold.value),d=deleted.value.trim()===''?NaN:Number(deleted.value);if(!Number.isSafeInteger(n)||n<0||n>1000000||!Number.isInteger(d)||d<0||d>100){status='Check the fee and percentages.';statusKind='no';drawFoot();return;}sendFee(['board',hold.hold,row.kind,row.amount,row.deleted,n,d],id);};cell.appendChild(save);tr.appendChild(cell);table.appendChild(tr);
    });elBody.appendChild(table);
  }
  function ruleFamily(key) {
    if (['fishing', 'crafting', 'craftwork'].indexOf(key) >= 0) return 'Crafting';
    if (['equipment', 'spellDamage', 'combat-rules'].indexOf(key) >= 0) return 'Combat';
    return '';
  }
  function ruleSubnav(key) {
    var family = ruleFamily(key);
    if (!family || !character || character.creating) return null;
    var labels = family === 'Crafting' ? [['fishing','Fishing'],['crafting','Recipes']] : [['equipment','Weapons'],['spellDamage','Spells'],['combat-rules','Whole server']];
    if (family === 'Crafting' && tabOf('craftwork')) {
      var fields = view && view.pages && view.pages.craftwork && view.pages.craftwork.fields || [];
      ['Mining','Hunting','Farming','Woodcutting','Cooking'].forEach(function (kind) {
        if (fields.some(function (f) { return f.group === kind; })) labels.push(['craftwork',kind]);
      });
    }
    if (key === 'craftwork' && !labels.some(function (p) { return p[0] === key && p[1] === craftingKind; })) {
      var first = labels.find(function (p) { return p[0] === key; });
      if (first) craftingKind = first[1];
    }
    var row = el('div', 'rule-subnav');
    row.setAttribute('role','tablist');
    row.setAttribute('aria-label',family + ' settings');
    labels.forEach(function (pair) {
      if (!tabOf(pair[0])) return;
      var selected = key === pair[0] && (key !== 'craftwork' || craftingKind === pair[1]);
      var button = navButton(row,pair[1],selected,'data-rule-page',function () {
        if (pair[0] === 'craftwork') {
          craftingKind = pair[1];
          if (key === 'craftwork') { draw(true); return; }
        }
        choose(pair[0]);
      });
      button.classList.add('tsbtn');
    });
    return row;
  }
  function requestTradeLog() {
    var now=Date.now();
    if(now-tradeRequested<1000){status='Wait a second before searching again.';statusKind='no';drawFoot();return;}
    if(net('/menustaff tradelog '+encodeURIComponent(JSON.stringify(tradeFilters)))){tradeRequested=now;tradeDetails=-1; if(view)view.tradeLog=null;}
    else {status='Could not request the trade log.';statusKind='no';drawFoot();}
  }
  function tradeLogView() {
    var data=view&&view.tradeLog, form=el('div','row');
    if(data&&(!character||!character.identity||Number(data.profile)!==Number(character.identity.profile)))data=null;
    var q=el('input');q.type='search';q.placeholder='Name, item or number';q.maxLength=64;q.value=tradeFilters.q;
    q.setAttribute('aria-label','Search trade log');q.oninput=function(){tradeFilters.q=q.value;};
    var period=el('select'),kind=el('select'),flag=el('input');period.setAttribute('aria-label','Trade log period');kind.setAttribute('aria-label','Trade log category');flag.type='checkbox';flag.checked=tradeFilters.flagged;
    [[1,'Last 24 hours'],[7,'Last 7 days'],[30,'Last 30 days'],[90,'Last 90 days']].forEach(function(p){var o=el('option','',p[1]);o.value=p[0];period.appendChild(o);});
    [['','Everything'],['trade','Player trades'],['sale','Company sales'],['take','Taken or picked up'],['drop','Dropped'],['put','Stored'],['takeback','Taken back']].forEach(function(p){var o=el('option','',p[1]);o.value=p[0];kind.appendChild(o);});
    period.value=String(tradeFilters.days);kind.value=tradeFilters.kind;
    period.onchange=function(){tradeFilters.days=Number(period.value);};kind.onchange=function(){tradeFilters.kind=kind.value;};flag.onchange=function(){tradeFilters.flagged=flag.checked;};
    var flagged=el('label','','Flagged only ');flagged.appendChild(flag);
    var search=el('button','tsbtn primary','Search');search.onclick=function(){requestTradeLog();draw(true);};
    q.onkeydown=function(e){if(e.key==='Enter'){e.preventDefault();search.click();}};
    [kind,period,q,flagged,search].forEach(b=>form.appendChild(b));elBody.appendChild(form);
    if(!data||JSON.stringify(data.query)!==JSON.stringify(tradeFilters)){elBody.appendChild(el('p','dim',tradeRequested&&Date.now()-tradeRequested<8000?'Loading…':'Search for transactions.'));return;}
    if(data.error){elBody.appendChild(el('p','said no',data.error));return;}
    var rows=data.rows||[],table=el('table'),head=el('tr');
    ['When','From','To','What','Gold','Where'].forEach(x=>head.appendChild(el('th','',x)));table.appendChild(head);
    function who(p,fallback){return p?(p.name||'Character')+' #'+p.pid:(fallback||'—');}
    function items(list){return (list||[]).map(t=>String(t.c)+' '+String(t.n||t.desc)).join(', ');}
    rows.forEach(function(row,index){
      var tr=el('tr'),when=el('td','dim',new Date(row.at).toLocaleString());
      var detail=el('button','tsbtn',row.flagged?'Flagged · Details':'Details');detail.onclick=function(){tradeDetails=tradeDetails===index?-1:index;draw(true);};when.appendChild(detail);tr.appendChild(when);
      tr.appendChild(el('td','',who(row.from,row.source)));tr.appendChild(el('td','',who(row.to,row.source)));
      var what=items(row.things), reverse=items(row.backThings);tr.appendChild(el('td','',what||cap(row.kind)));
      tr.appendChild(el('td','',String(row.gold||0)));tr.appendChild(el('td','dim',String(row.where||'')));table.appendChild(tr);
      if(tradeDetails===index){
        var d=el('tr'),cell=el('td');cell.colSpan=6;
        cell.appendChild(el('div','name',cap(row.kind)+(row.flagged?' · Flagged':'')));
        if(row.source)cell.appendChild(el('div','dim',row.source));
        if(reverse||row.backGold)cell.appendChild(el('div','','Return: '+[reverse,row.backGold?row.backGold+' gold':''].filter(Boolean).join(' · ')));
        if(row.from&&row.from.account)cell.appendChild(el('div','dim','From account '+row.from.account));
        if(row.to&&row.to.account)cell.appendChild(el('div','dim','To account '+row.to.account));
        d.appendChild(cell);table.appendChild(d);
      }
    });
    elBody.appendChild(table);
    if(!rows.length)elBody.appendChild(el('p','dim','No matching transactions.'));
    if(data.more)elBody.appendChild(el('p','dim','More results available. Narrow your search.'));
  }

  function drawSettings(key) {
    var page = view && view.pages && view.pages[key];
    if (view && view.said) elBody.appendChild(el('div', 'said' + (view.ok === false ? ' no' : ''), String(view.said)));
    if (view && view.error) elBody.appendChild(el('div', 'said no', String(view.error)));
    if (!page) {
      var availableRules = ruleSubnav(key);
      if (availableRules) elBody.appendChild(availableRules);
      elBody.appendChild(el('p', 'lead', 'The server has not sent this tab yet.')); return;
    }
    if (!character || character.creating) elBody.appendChild(el('p', 'lead', String(page.lead || '')));
    if ((!character || character.creating) && view.changed && view.changed.at) {
      elBody.appendChild(el('p', 'lead', 'Last saved ' + String(view.changed.at).replace('T', ' ').slice(0, 16) + ' UTC' +
        (view.changed.by ? ', by ' + String(view.changed.by) : '') + '. Every save is in the staff log.'));
    }
    var mine = typed[key] || (typed[key] = {});
    var resetAll = false;
    var boxes = [];
    var table = el('table');
    var splitTreeRules=key==='treeRules'&&character&&!character.creating;
    if(splitTreeRules){
      var chips=el('div','row');chips.setAttribute('role','tablist');chips.setAttribute('aria-label','Skill tree settings');
      ['Skills','Unlocks','Points and changes'].forEach(function(name){
        var button=navButton(chips,name,treeRuleGroup===name,'data-tree-rule-page',function(){treeRuleGroup=name;draw(true);});button.classList.add('tsbtn');
      });elBody.appendChild(chips);
    }
    var group = null;
    var subnav = ruleSubnav(key);
    if (subnav) elBody.appendChild(subnav);
    (Array.isArray(page.fields) ? page.fields : []).forEach(function (f) {
      if (f.group !== group) {
        group = f.group;
        var hr = el('tr');
        if (subnav && key === 'craftwork' && group !== craftingKind) hr.style.display = 'none';
        if(splitTreeRules&&group!==treeRuleGroup)hr.style.display='none';
        hr.appendChild(el('th', '', String(group || '')));
        hr.appendChild(el('th', '', 'Value'));
        hr.appendChild(el('th', '', 'Its own'));
        table.appendChild(hr);
      }
      var tr = el('tr');
      if (subnav && key === 'craftwork' && f.group !== craftingKind) tr.style.display = 'none';
      if(splitTreeRules&&f.group!==treeRuleGroup)tr.style.display='none';
      tr.setAttribute('data-row-key', f.key);
      var name=el('td','',String(f.label));
      if(character&&!character.creating&&f.live)name.appendChild(el('span','tag','Live'));
      tr.appendChild(name);
      var td = el('td');
      var box = el('input');
      box.setAttribute('type', 'number');
      box.setAttribute('aria-label', String(f.label) + ', ' + String(f.unit));
      box.setAttribute('min', String(f.min)); box.setAttribute('max', String(f.max)); box.setAttribute('step', String(f.step));
      box.value = Object.prototype.hasOwnProperty.call(mine, f.key) ? mine[f.key] : fmt(f.value);
      box.oninput = function () {
        resetAll=false;
        if (box.value !== fmt(f.value)) mine[f.key] = box.value; else delete mine[f.key];
        if (character && !character.creating) updateDirty();
      };
      boxes.push({ f: f, box: box });
      td.appendChild(box);
      td.appendChild(document.createTextNode(' ' + String(f.unit)));
      tr.appendChild(td);
      tr.appendChild(el('td', 'dim', fmt(f.def)));
      table.appendChild(tr);
    });
    var row = el('div', 'row');
    var dirty = el('span','dim','');
    function updateDirty() { dirty.textContent = Object.keys(mine).length ? Object.keys(mine).length + ' unsaved' : 'Saved'; }
    var saveBtn = el('button', 'tsbtn primary', 'Save');
    saveBtn.onclick = function () {
      var pairs = [];
      for (var i = 0; i < boxes.length; i++) {
        var f = boxes[i].f, raw = String(boxes[i].box.value || '').trim(), n = Number(raw);
        if(character&&!character.creating&&!Object.prototype.hasOwnProperty.call(mine,f.key))continue;
        var why = (!raw || !isFinite(n)) ? String(f.label) + ' needs a number.'
          : (n < f.min || n > f.max) ? String(f.label) + ' is from ' + f.min + ' to ' + f.max + '.'
          : (f.integer && Math.floor(n) !== n) ? String(f.label) + ' is a whole number.' : '';
        if (why) {
          status = why + ' Nothing was sent.'; statusKind = 'no';
          if (key === 'craftwork' && subnav && f.group !== craftingKind) {
            craftingKind = f.group;
            draw(true);
            var invalidRow = elBody.querySelector('[data-row-key="' + f.key + '"] input');
            if (invalidRow) invalidRow.focus();
          } else if (splitTreeRules && f.group !== treeRuleGroup) {
            treeRuleGroup = f.group;
            draw(true);
            var treeRow = elBody.querySelector('[data-row-key="' + f.key + '"] input');
            if (treeRow) treeRow.focus();
          } else { drawFoot(); boxes[i].box.focus(); }
          return;
        }
        pairs.push(f.key + '=' + fmt(n));
      }
      var command=resetAll?'/menustaff reset '+key+' '+String(view.session)+' '+String(view.revision):'/menustaff save '+key+' '+String(view.session)+' '+String(view.revision)+' '+pairs.join(' ');
      if(command.length>8000){status='Too many edits for one save. Save one group at a time.';statusKind='no';drawFoot();return;}
      if (!net(command)) {
        status = 'Could not send the changes. Try again.'; statusKind = 'no'; drawFoot(); return;
      }
      typed[key] = {};
      mine = typed[key]; updateDirty();
      status = 'Sent. The server says here what it kept.'; statusKind = '';
      drawFoot();
    };
    var again = el('button', 'tsbtn', character && !character.creating ? 'Undo' : 'Draw again');
    again.onclick = function () { typed[key] = {}; status = ''; statusKind = ''; if (character && !character.creating) draw(true); else { drawFoot(); net('/menustaff view'); } };
    var own = el('button', 'tsbtn', character && !character.creating ? 'Reset' : 'Its own numbers');
    own.onclick = function () {
      var singleGroup = !!(subnav && key === 'craftwork');
      resetAll=!!(character&&!character.creating&&!singleGroup&&!splitTreeRules);
      boxes.forEach(function (b) {
        if ((singleGroup && b.f.group !== craftingKind) || (splitTreeRules && b.f.group !== treeRuleGroup)) return;
        b.box.value = fmt(b.f.def);
        if (b.box.value !== fmt(b.f.value)) mine[b.f.key] = b.box.value; else delete mine[b.f.key];
      });
      updateDirty();
      status = singleGroup ? craftingKind + ' defaults are ready to save.' : splitTreeRules ? treeRuleGroup + ' defaults are ready to save.' : 'Defaults are ready to save.'; statusKind = '';
      drawFoot();
    };
    row.appendChild(saveBtn); row.appendChild(again); row.appendChild(own);
    if (character && !character.creating) { row.appendChild(dirty); updateDirty(); }
    elBody.appendChild(row);
    elBody.appendChild(table);
  }
  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function assign(t) {
    for (var i = 1; i < arguments.length; i++) {
      var s = arguments[i];
      if (s) { for (var k in s) { if (own(s, k)) { t[k] = s[k]; } } }
    }
    return t;
  }
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function later(fn, ms) { try { return setTimeout(fn, ms); } catch (e) { return 0; } }
  function stopLater(id) { if (id) clearTimeout(id); }
  var ANSWERS = ['ownerPanelSpellDamageState', 'ownerPanelEquipmentState', 'ownerPanelEquipmentResult', 'ownerPanelCraftingState', 'ownerPanelCraftingResult', 'ownerPanelCraftingChoices'];
  var hearing = {};
  function on(type, fn) {
    (hearing[type] = hearing[type] || []).push(fn);
    return function () { hearing[type] = (hearing[type] || []).filter(function (f) { return f !== fn; }); };
  }
  function emit(type, detail) {
    (hearing[type] || []).slice().forEach(function (fn) {
      try { fn(detail); } catch (e) { console.log('[menu] ' + type + ' threw: ' + e); }
    });
  }
  if (typeof window.addEventListener === 'function') {
    ANSWERS.forEach(function (type) {
      window.addEventListener(type, function (ev) { emit(type, ev ? ev.detail : undefined); });
    });
  }
  var PACKAGE_REQUESTS = {
    ownerPanelSpellDamageQuery: function (p) { window.skyrimPlatform.sendMessage('ownerPanelSpellDamageQuery', p); },
    ownerPanelSpellDamageSave: function (p) { window.skyrimPlatform.sendMessage('ownerPanelSpellDamageSave', p); },
    ownerPanelEquipmentQuery: function (p) { window.skyrimPlatform.sendMessage('ownerPanelEquipmentQuery', p); },
    ownerPanelEquipmentSave: function (p) { window.skyrimPlatform.sendMessage('ownerPanelEquipmentSave', p); },
    ownerPanelCraftingQuery: function (p) { window.skyrimPlatform.sendMessage('ownerPanelCraftingQuery', p); },
    ownerPanelCraftingSave: function (p) { window.skyrimPlatform.sendMessage('ownerPanelCraftingSave', p); }
  };
  function send(type, payload) {
    if (!own(PACKAGE_REQUESTS, type)) return;
    try { PACKAGE_REQUESTS[type](payload); }
    catch (err) { console.log('[menu] Could not send engine panel request: ' + type + ': ' + err); }
  }
  function h(tag, props) {
    var kids = [];
    (function add(list) {
      for (var i = 0; i < list.length; i++) {
        var k = list[i];
        if (k === null || k === undefined || k === false || k === true || k === '') continue;
        if (Array.isArray(k)) { add(k); continue; }
        kids.push(typeof k === 'object' ? k : { t: '#', v: String(k) });
      }
    })(Array.prototype.slice.call(arguments, 2));
    return { t: tag, p: props || {}, c: kids };
  }
  function sameNode(node, v) {
    if (!node) return false;
    if (v.t === '#') return node.nodeType === 3;
    if (node.nodeType !== 1 || node.tagName !== v.t.toUpperCase()) return false;
    if ((node.__key || '') !== (v.p.key === undefined || v.p.key === null ? '' : String(v.p.key))) return false;
    if (v.t === 'input' && (node.getAttribute('type') || '') !== String(v.p.type || '')) return false;
    return true;
  }
  function handler(node, name) {
    return function (ev) {
      var e = ev || {};
      if (!e.target) e.target = node;
      if (typeof e.preventDefault !== 'function') { e.preventDefault = function () {}; }
      if (typeof e.stopPropagation !== 'function') { e.stopPropagation = function () {}; }
      // A form never leaves the page: the game's browser would load it again.
      if (name === 'onsubmit') { e.preventDefault(); }
      var fn = node.__on && node.__on[name];
      return fn ? fn(e) : undefined;
    };
  }
  function setProps(node, next, prev) {
    var k;
    for (k in prev) {
      if (!own(prev, k) || own(next, k)) continue;
      if (k.indexOf('on') === 0) { node.__on[k] = null; node[k] = null; }
      else if (k === 'className') node.className = '';
      else if (k === 'disabled') node.disabled = false;
      else if (k === 'checked') node.checked = false;
      else if (k !== 'key' && k !== 'ref' && k !== 'value') node.removeAttribute(k);
    }
    for (k in next) {
      if (!own(next, k)) continue;
      var v = next[k];
      if (k === 'key') { node.__key = v === undefined || v === null ? '' : String(v); }
      else if (k === 'ref') { /* handed the element after it is laid */ }
      else if (k.indexOf('on') === 0) {
        node.__on = node.__on || {};
        node.__on[k] = v || null;
        if (!node[k] || !node[k].__menu) { node[k] = handler(node, k); node[k].__menu = true; }
      }
      else if (k === 'className') { if (node.className !== String(v || '')) node.className = String(v || ''); }
      else if (k === 'value') {
        // A box's value is its state; an option's is its attribute, which the select's value is then matched against.
        if (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA') setValue(node, v);
        else if (node.tagName !== 'SELECT') { var sv = v === null || v === undefined ? '' : String(v); if (node.getAttribute('value') !== sv) node.setAttribute('value', sv); }
      }
      else if (k === 'checked') { node.checked = !!v; }
      else if (k === 'disabled') { node.disabled = !!v; }
      else if (v === null || v === undefined || v === false) { node.removeAttribute(k); }
      else { var s = v === true ? '' : String(v); if (node.getAttribute(k) !== s) node.setAttribute(k, s); }
    }
  }
  /* A controlled box, as React keeps one: the state's value, unless the box being typed in already reads as it. */
  function setValue(node, v) {
    var want = v === null || v === undefined ? '' : String(v);
    var have = String(node.value === undefined || node.value === null ? '' : node.value);
    if (have === want) return;
    var typing = document.activeElement === node;
    if (typing && node.getAttribute('type') === 'number' && have !== '' && Number(have) === Number(want)) return;
    node.value = want;
  }
  function make(v) {
    if (v.t === '#') return document.createTextNode(v.v);
    var node = document.createElement(v.t);
    if (v.t === 'input' && v.p.type) node.setAttribute('type', String(v.p.type));
    node.__on = {};
    setProps(node, v.p, {});
    node.__p = v.p;
    layKids(node, v.c);
    if (v.t === 'select' && own(v.p, 'value')) setValue(node, v.p.value);
    if (typeof v.p.ref === 'function') v.p.ref(node);
    return node;
  }
  function layKids(parent, list) {
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      var cur = parent.childNodes[i] || null;
      if (sameNode(cur, v)) {
        if (v.t === '#') { if (cur.nodeValue !== v.v) cur.nodeValue = v.v; }
        else {
          setProps(cur, v.p, cur.__p || {});
          cur.__p = v.p;
          layKids(cur, v.c);
          if (v.t === 'select' && own(v.p, 'value')) setValue(cur, v.p.value);
          if (typeof v.p.ref === 'function') v.p.ref(cur);
        }
      } else {
        parent.insertBefore(make(v), cur);
      }
    }
    while (parent.childNodes.length > list.length) parent.removeChild(parent.childNodes[list.length]);
  }

  /*
    A panel's effects, as React's useEffect: fx(panel, name, deps, fn) runs
    fn after the draw when deps changed since the last one, with the cleanup
    fn returned last time run first. Unmounting a panel runs every cleanup.
  */
  var pendingFx = [];
  function fx(panel, name, deps, fn) {
    var e = panel.fx[name];
    var changed = !e || !deps || e.deps.length !== deps.length || deps.some(function (d, i) { return d !== e.deps[i]; });
    if (changed) pendingFx.push({ panel: panel, name: name, deps: deps || [], fn: fn });
  }
  function runFx() {
    var list = pendingFx; pendingFx = [];
    list.forEach(function (p) {
      if (p.panel.gone) return;
      var e = p.panel.fx[p.name];
      if (e && e.cleanup) { try { e.cleanup(); } catch (x) { console.log('[menu] Could not clean up editor effect: ' + x); } }
      var cleanup = p.fn();
      p.panel.fx[p.name] = { deps: p.deps, cleanup: typeof cleanup === 'function' ? cleanup : null };
    });
  }
  function newPanel() { return { fx: {}, gone: false }; }
  function unmountPanel(panel) {
    if (!panel || panel.gone) return;
    panel.gone = true;
    for (var k in panel.fx) {
      if (own(panel.fx, k) && panel.fx[k].cleanup) { try { panel.fx[k].cleanup(); } catch (x) { console.log('[menu] Could not close editor effect: ' + x); } }
    }
  }

  // ------------------------------------------------------------ text --
  /* The package's useUiText: the English text, with {0}, {1} ... filled in. */
  function ui(text, args) {
    var s = String(text === undefined || text === null ? '' : text);
    if (args) s = s.replace(/\{(\d+)\}/g, function (m, k) { return args[k] !== undefined ? String(args[k]) : m; });
    return s;
  }
  ui.language = 'en';
  function localTime(at) { try { return new Date(at).toLocaleString(ui.language); } catch (e) { return String(at); } }

  var SPELL_DAMAGE_MAX = 10000;
  function validSpellDamage(v) { return typeof v === 'number' && isFinite(v) && v >= 0 && v <= SPELL_DAMAGE_MAX; }
  var EQUIPMENT_VALUE_MAX = { WEAP: 32767, AMMO: 32767 };
  function validEquipmentValue(kind, v) {
    return (kind === 'WEAP' || kind === 'AMMO') && typeof v === 'number' && Math.floor(v) === v && v >= 0 && v <= EQUIPMENT_VALUE_MAX[kind];
  }
  function equipmentIdentity(desc) {
    if (typeof desc !== 'string' || desc.length > 300) return undefined;
    var m = /^([0-9a-f]{1,6}):([^\\/:\x00-\x1f]+\.(?:esm|esp|esl))$/i.exec(desc);
    return m ? { localId: parseInt(m[1], 16), plugin: m[2] } : undefined;
  }
  var CRAFTING_PAGE = 20;
  function craftInteger(v, min, max) { return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max; }
  function validCraftingValue(kind, raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || kind !== 'recipe') return false;
    var v = raw;
    var lower = function (s) { return String(s).toLowerCase(); };
    var uniq = function (list) { var seen = {}; return list.every(function (x) { var k = lower(x); if (seen[k]) return false; seen[k] = true; return true; }); };
    return typeof v.enabled === 'boolean' && !!equipmentIdentity(v.output) && !!equipmentIdentity(v.station) &&
      craftInteger(v.count, 1, 65535) && Array.isArray(v.inputs) && v.inputs.length >= 1 && v.inputs.length <= 32 &&
      v.inputs.every(function (i) { return i && equipmentIdentity(i.desc) && craftInteger(i.count, 1, 100000); }) &&
      uniq(v.inputs.map(function (i) { return i.desc; })) &&
      (v.replaceNativeConditions === undefined || (v.replaceNativeConditions === true && Array.isArray(v.gates) && v.gates.length > 0)) &&
      (v.gates === null || (Array.isArray(v.gates) && v.gates.length <= 16 && v.gates.every(function (g) { return !!equipmentIdentity(g); }) && uniq(v.gates)));
  }

  // ------------------------------------------------------------ PanelSelect.tsx --
  /*
    "HTML popup: Skyrim CEF does not reliably draw native select popups."
    One list is open at a time; a mouse press anywhere else shuts it.
  */
  var openSelect = '', openSelectRoot = null;
  if (typeof document.addEventListener === 'function') {
    document.addEventListener('mousedown', function (ev) {
      if (!openSelect) return;
      if (openSelectRoot && ev && ev.target && openSelectRoot.contains && openSelectRoot.contains(ev.target)) return;
      openSelect = ''; openSelectRoot = null; redraw();
    });
  }
  function PanelSelect(id, o) {
    var labels = o.labels || {};
    var disabled = !!o.disabled;
    if (disabled && openSelect === id) { openSelect = ''; }
    var open = openSelect === id;
    var name = function (v) { return own(labels, v) && labels[v] !== undefined && labels[v] !== null ? labels[v] : null; };
    return h('div', { className: 'op-custom-select ' + (open ? 'open' : ''), ref: function (node) { if (openSelect === id) openSelectRoot = node; } },
      h('button', { type: 'button', 'aria-label': o.ariaLabel, 'aria-expanded': open ? 'true' : 'false', className: 'op-select-trigger',
                    disabled: disabled || !o.options.length,
                    onclick: function () { openSelect = open ? '' : id; redraw(); },
                    onkeydown: function (e) { if (e.key === 'Escape' && openSelect === id) { openSelect = ''; e.stopPropagation(); redraw(); } } },
        h('span', null, name(o.value) !== null ? name(o.value) : (o.value || o.placeholder)),
        h('span', { className: 'op-select-arrow' }, '⌄')),
      open && h('div', { className: 'op-select-options' }, o.options.map(function (option) {
        return h('button', { type: 'button', key: option, className: option === o.value ? 'active' : '',
                             onclick: function () { o.onChange(option); openSelect = ''; redraw(); } },
          name(option) !== null ? name(option) : option);
      })));
  }

  // ------------------------------------------------------------ SpellDamagePanel.tsx --
  function SpellDamagePanel() {
    var P = newPanel();
    var s = { filter: { search: '', onlyChanged: false }, search: '', state: null, edit: null, pending: false, message: '', request: '' };
    function sendRequest(type, payload) {
      s.request = 'spell-damage-' + Date.now() + '-' + Math.random();
      s.pending = true; s.message = '';
      send(type, assign({}, payload, { requestId: s.request }));
      redraw();
    }
    function query(next, page) { s.filter = next; sendRequest('ownerPanelSpellDamageQuery', assign({}, next, { page: page || 0 })); }
    function receive(detail) {
      if (!s.request || !detail || detail.requestId !== s.request) return;
      s.request = ''; s.pending = false; s.message = detail.message || '';
      if (detail.ok) { s.state = detail; s.edit = null; }
      redraw();
    }
    function render() {
      fx(P, 'listen', [], function () { var off = on('ownerPanelSpellDamageState', receive); query({ search: '', onlyChanged: false }); return off; });
      fx(P, 'wait', [s.pending], function () {
        if (!s.pending) return undefined;
        var timer = later(function () { s.request = ''; s.pending = false; s.message = 'No response. Refresh and try again.'; redraw(); }, 15000);
        return function () { stopLater(timer); };
      });
      var state = s.state, edit = s.edit;
      var selected = state && edit ? (state.rows || []).filter(function (r) { return r.desc === edit.desc; })[0] : undefined;
      var editedDamage = edit && edit.value.trim() ? Number(edit.value) : NaN;
      var save = function (reset) {
        if (!state || !selected || (!reset && !validSpellDamage(editedDamage))) return;
        sendRequest('ownerPanelSpellDamageSave', assign({}, s.filter, { page: state.page, session: state.session,
          expectedRevision: state.revision, desc: selected.desc, reset: reset }, reset ? {} : { value: editedDamage }));
      };
      return h('div', { className: 'op-pane' },
        // The package's line, with the house rule's one word changed: "character" for the word it bans.
        h('p', null, ui('Base damage is calculated before character and dual-casting multipliers and ward absorption. For concentration spells, the value applies per hit.')),
        h('form', { className: 'op-searchbar', onsubmit: function () { query(assign({}, s.filter, { search: s.search })); } },
          h('input', { className: 'op-search', 'aria-label': ui('Find spell'), placeholder: ui('Spell name, Editor ID or Form ID'),
            maxlength: 100, disabled: s.pending, value: s.search, oninput: function (e) { s.search = e.target.value; redraw(); } }),
          h('button', { disabled: s.pending, type: 'submit', onclick: function (e) { e.preventDefault(); query(assign({}, s.filter, { search: s.search })); } }, ui('Search')),
          h('button', { disabled: s.pending, type: 'button', onclick: function () { query(s.filter, state && state.page); } }, ui('Refresh')),
          h('label', null, h('input', { type: 'checkbox', checked: s.filter.onlyChanged, disabled: s.pending,
            onchange: function (e) { query({ search: s.search, onlyChanged: !!e.target.checked }); } }), ' ', ui('Modified only'))),
        s.message && h('p', { role: 'status' }, ui(s.message)),
        selected && h('form', { className: 'op-searchbar', onsubmit: function () { save(false); } },
          h('label', null, ui('Base damage'), ' ', h('input', { className: 'op-search', type: 'number', min: 0, max: SPELL_DAMAGE_MAX, step: 'any',
            value: edit ? edit.value : '', disabled: s.pending,
            oninput: function (e) { s.edit = { desc: selected.desc, value: e.target.value }; redraw(); } })),
          h('button', { type: 'submit', disabled: s.pending || !validSpellDamage(editedDamage), onclick: function (e) { e.preventDefault(); save(false); } }, ui('Save')),
          h('button', { type: 'button', disabled: s.pending || !selected.overridden, onclick: function () { save(true); } }, ui('Reset to default'))),
        state && [
          (state.rows || []).length ? h('table', { className: 'op-table' },
            h('thead', null, h('tr', null, h('th', null, ui('Spell')), h('th', null, ui('Default')), h('th', null, ui('Base damage')))),
            h('tbody', null, state.rows.map(function (row) {
              return h('tr', { key: row.desc },
                h('td', null, h('button', { className: 'op-linkish', type: 'button', disabled: s.pending,
                  'aria-pressed': String(!!selected && selected.desc === row.desc), title: row.editorId,
                  onclick: function () { s.edit = { desc: row.desc, value: String(row.value) }; redraw(); } }, row.name), ' ', h('small', null, row.desc)),
                h('td', null, String(row.original)), h('td', null, String(row.value)));
            }))) : h('p', null, ui('No spells found.')),
          state.pages > 1 && h('div', { className: 'op-searchbar' },
            h('button', { type: 'button', disabled: s.pending || state.page === 0, onclick: function () { query(s.filter, state.page - 1); } }, ui('Previous')),
            h('span', null, (state.page + 1) + ' / ' + state.pages),
            h('button', { type: 'button', disabled: s.pending || state.page + 1 >= state.pages, onclick: function () { query(s.filter, state.page + 1); } }, ui('Next')))
        ]);
    }
    return { panel: P, render: render, dirty: function () {
      if (!s.edit || !s.state || s.pending) return false;
      var row = (s.state.rows || []).filter(function (r) { return r.desc === s.edit.desc; })[0];
      return !!row && String(row.value) !== s.edit.value;
    } };
  }

  // ------------------------------------------------------------ EquipmentBalancePanel.tsx --
  function EquipmentBalancePanel() {
    var P = newPanel();
    var s = { filter: { search: '', kind: '', plugin: '', onlyChanged: false, page: 0 }, state: null, selected: null, value: '',
              message: '', failed: false, loading: false, saving: false, requestId: 0, saveId: null };
    var prefix = 'equip-' + Date.now() + '-' + Math.random(), next = 0;
    function nextRequest() { return prefix + ':' + (++next); }
    var displayValue = function (base) { return base === null || base === undefined ? ui('Automatic') : String(base); };
    function query() {
      s.loading = true;
      send('ownerPanelEquipmentQuery', assign({}, s.filter, { requestId: (s.requestId = nextRequest()) }));
      redraw();
    }
    function receive(page) {
      if (!page || page.requestId !== s.requestId) return;
      s.loading = false;
      if (!page.ok) { s.failed = true; s.message = page.message || ui('Could not load items.'); redraw(); return; }
      s.state = page;
      var want = s.selected && s.selected.desc;
      var next = (page.rows || []).filter(function (r) { return r.desc === want; })[0] || (page.rows || [])[0] || null;
      s.selected = next; s.value = !next || next.value === null || next.value === undefined ? '' : String(next.value);
      redraw();
    }
    function result(response) {
      if (!response || response.requestId !== s.saveId) return;
      s.saving = false; s.saveId = null;
      s.failed = !response.ok; s.message = response.message || '';
      if (!response.ok) query(); else redraw();
    }
    function setFilter(next) { s.filter = next; redraw(); }
    function changeFilter(patch) { s.selected = null; setFilter(assign({}, s.filter, patch, { page: 0 })); }
    function choose(row) { s.selected = row; s.value = row.value === null || row.value === undefined ? '' : String(row.value); s.message = ''; redraw(); }
    function save(reset) {
      var state = s.state, selected = s.selected;
      if (!state || !selected || s.saving || s.loading) return;
      var numeric = s.value.trim() === '' ? NaN : Number(s.value);
      if (!reset && !validEquipmentValue(selected.kind, numeric)) {
        s.failed = true; s.message = ui('Enter an integer from 0 to {0}.', { 0: EQUIPMENT_VALUE_MAX[selected.kind] }); redraw(); return;
      }
      s.saving = true; s.message = '';
      s.saveId = s.requestId = nextRequest();
      send('ownerPanelEquipmentSave', { filter: s.filter, requestId: s.saveId, session: state.session, expectedRevision: state.revision,
        desc: selected.desc, kind: selected.kind, value: numeric, reset: reset });
      redraw();
    }
    function render() {
      fx(P, 'listen', [], function () {
        var a = on('ownerPanelEquipmentState', receive), b = on('ownerPanelEquipmentResult', result);
        return function () { a(); b(); };
      });
      fx(P, 'filter', [s.filter], function () { var timer = later(query, 250); return function () { stopLater(timer); }; });
      fx(P, 'wait', [s.loading, s.saving], function () {
        if (!s.loading && !s.saving) return;
        var timer = later(function () { s.loading = false; s.saving = false; s.failed = true; s.message = 'No server response. Refresh to check the current state.'; redraw(); }, 15000);
        return function () { stopLater(timer); };
      });
      var state = s.state, selected = s.selected;
      var pages = Math.max(1, Math.ceil(((state && state.total) || 0) / 40));
      var types = { WEAP: ui('Weapon'), AMMO: ui('Ammunition') };
      return h('div', { className: 'equipment-balance' },
        h('div', { className: 'eb-filters' },
          h('input', { 'aria-label': ui('Search items'), placeholder: ui('Search name, EditorID or FormID'), value: s.filter.search, disabled: s.saving,
            oninput: function (e) { changeFilter({ search: e.target.value }); } }),
          PanelSelect('eb-kind', { ariaLabel: ui('Item type'), placeholder: ui('All item types'), value: s.filter.kind, disabled: s.saving,
            options: ['', 'WEAP', 'AMMO'], labels: { '': ui('All item types'), WEAP: ui('Weapons'), AMMO: ui('Arrows and bolts') },
            onChange: function (kind) { changeFilter({ kind: kind }); } }),
          PanelSelect('eb-plugin', { ariaLabel: ui('Source mod'), placeholder: ui('All mods'), value: s.filter.plugin, disabled: s.saving,
            options: [''].concat((state && state.plugins) || []), labels: { '': ui('All mods') }, onChange: function (plugin) { changeFilter({ plugin: plugin }); } }),
          h('label', null, h('input', { type: 'checkbox', checked: s.filter.onlyChanged, disabled: s.saving,
            onchange: function (e) { changeFilter({ onlyChanged: !!e.target.checked }); } }), ' ', ui('Modified only')),
          h('button', { disabled: s.saving || s.loading, onclick: query }, ui('Refresh'))),
        s.message && h('div', { className: s.failed ? 'eb-error' : 'eb-success', role: s.failed ? 'alert' : 'status' }, s.message),
        h('div', { className: 'eb-layout' },
          h('div', { className: 'eb-list', 'aria-busy': String(s.loading) },
            h('div', { className: 'eb-list-header' }, s.loading ? ui('Loading…') : ui('{0} items', { 0: (state && state.total) || 0 })),
            state && (state.rows || []).map(function (row) {
              var id = equipmentIdentity(row.desc);
              return h('button', { key: row.desc, disabled: s.saving || s.loading, className: selected && selected.desc === row.desc ? 'selected' : '',
                onclick: function () { choose(row); } },
                h('strong', null, row.name), h('small', null, types[row.kind] + ' · ' + (id ? id.plugin : '')),
                h('span', null, row.overridden ? displayValue(row.original) + ' → ' + displayValue(row.value) : displayValue(row.original)));
            }),
            state && !(state.rows || []).length && !s.loading && h('p', null, ui('No items match this filter.')),
            h('div', { className: 'eb-pages' },
              h('button', { disabled: s.saving || s.loading || !state || state.page <= 0,
                onclick: function () { setFilter(assign({}, s.filter, { page: state.page - 1 })); } }, ui('Previous')),
              h('span', null, (((state && state.page) || 0) + 1) + ' / ' + pages),
              h('button', { disabled: s.saving || s.loading || !state || state.page + 1 >= pages,
                onclick: function () { setFilter(assign({}, s.filter, { page: state.page + 1 })); } }, ui('Next')))),
          selected && h('div', { className: 'eb-editor' },
            h('h3', null, selected.name), h('code', null, selected.desc),
            h('dl', null, h('dt', null, ui('Mod base value')), h('dd', null, displayValue(selected.original)),
              h('dt', null, ui('Current server base value')), h('dd', null, displayValue(selected.value))),
            h('label', { 'for': 'equipment-base-value' }, ui('New base damage')),
            h('input', { id: 'equipment-base-value', type: 'number', min: '0', max: EQUIPMENT_VALUE_MAX[selected.kind], step: '1',
              value: s.value, disabled: s.saving || s.loading, oninput: function (e) { s.value = e.target.value; redraw(); } }),
            h('div', { className: 'eb-actions' },
              h('button', { disabled: s.saving || s.loading, onclick: function () { save(false); } }, s.saving ? ui('Saving…') : ui('Save and apply')),
              h('button', { disabled: s.saving || s.loading || !selected.overridden, onclick: function () { save(true); } }, ui('Restore mod value'))),
            selected.kind === 'AMMO' && h('p', null, ui('The shot\'s damage changes by the difference from the arrow\'s original base damage.')),
            // The package's line, with the house rule's one word changed: "character" for the word it bans.
            selected.kind !== 'AMMO' && h('p', null, ui('Applies to all copies of the item. Perks, spells and combat multipliers are calculated separately, so inventory values vary by character. Staff spell damage is excluded.')),
            selected.changedAt && h('small', null, ui('Last change: '), localTime(selected.changedAt), ' · ', String(selected.changedBy || '')))));
    }
    return { panel: P, render: render, dirty: function () {
      return !!s.selected && !s.saving && String(s.selected.value) !== s.value;
    } };
  }

  // ------------------------------------------------------------ CraftingEditorPanel.tsx --
  var numberValue = function (raw) { return String(raw).trim() === '' ? NaN : Number(raw); };
  var inputValue = function (v) { return isFinite(v) && v !== null ? v : ''; };
  function CraftingEditorPanel() {
    var P = newPanel();
    var s = { filter: { kind: 'recipe', search: '', profession: '', plugin: '', onlyChanged: false, onlyAmmo: false, page: 0, includeOriginalRecipes: false },
              page: null, selected: null, draft: null, draftPerk: '', loading: false, saving: false, message: '', failed: false,
              picker: null, choiceSearch: '', choices: [], choiceLoading: false, labels: {} };
    var sequence = 0, prefix = 'craft-' + Date.now() + '-' + Math.random();
    var rowRequest = '', saveRequest = '', choiceRequest = '';
    var nextId = function () { return prefix + ':' + (++sequence); };
    function query() {
      s.loading = true; rowRequest = nextId();
      send('ownerPanelCraftingQuery', assign({}, s.filter, { requestId: rowRequest }));
      redraw();
    }
    function selectRow(row) {
      s.selected = row; s.draft = row ? copy(row.value) : null;
      s.draftPerk = row && row.originalRecipe && row.originalRecipe.perk !== undefined && row.originalRecipe.perk !== null ? row.originalRecipe.perk : '';
    }
    function choose(row) { selectRow(row); s.picker = null; s.message = ''; redraw(); }
    function onState(response) {
      if (!response || response.requestId !== rowRequest) return;
      s.loading = false;
      if (!response.ok) { s.failed = true; s.message = response.message || ui('Could not load recipes.'); redraw(); return; }
      s.page = response; s.labels = assign({}, s.labels, response.refs || {});
      var key = s.selected ? s.selected.kind + ':' + s.selected.desc : '';
      var rows = response.rows || [];
      selectRow(rows.filter(function (r) { return r.kind + ':' + r.desc === key; })[0] || rows[0] || null);
      redraw();
    }
    function onResult(response) {
      if (!response || response.requestId !== saveRequest) return;
      // Failed saves preserve the draft; refreshing is an explicit action.
      saveRequest = ''; s.saving = false; s.failed = !response.ok; s.message = response.message || '';
      redraw();
    }
    function onChoices(response) {
      if (!response || response.requestId !== choiceRequest) return;
      s.choiceLoading = false; s.choices = response.ok ? (response.rows || []) : [];
      if (!response.ok) { s.failed = true; s.message = response.message || ui('Could not load items.'); }
      redraw();
    }
    function changeFilter(patch) {
      selectRow(null); s.picker = null; s.loading = true;
      rowRequest = ''; // Old responses cannot populate a different tab during debounce.
      s.filter = assign({}, s.filter, patch, { page: 0 });
      redraw();
    }
    function changePage(number) {
      selectRow(null); s.picker = null; s.loading = true; rowRequest = '';
      s.filter = assign({}, s.filter, { page: number });
      redraw();
    }
    function showPicker(value) { s.picker = value; s.choiceSearch = ''; redraw(); }
    function render() {
      fx(P, 'listen', [], function () {
        var a = on('ownerPanelCraftingState', onState), b = on('ownerPanelCraftingResult', onResult), c = on('ownerPanelCraftingChoices', onChoices);
        return function () { a(); b(); c(); };
      });
      fx(P, 'filter', [s.filter], function () { var timer = later(query, 250); return function () { stopLater(timer); }; });
      fx(P, 'picker', [s.picker, s.choiceSearch], function () {
        if (!s.picker) return undefined;
        var picker = s.picker, search = s.choiceSearch;
        choiceRequest = '';
        s.choiceLoading = true; s.choices = [];
        redraw();
        var timer = later(function () {
          choiceRequest = nextId();
          send('ownerPanelCraftingQuery', { target: 'choices', choiceKind: picker.kind, search: search, requestId: choiceRequest });
        }, 250);
        return function () { stopLater(timer); };
      });
      fx(P, 'wait', [s.loading, s.saving, s.choiceLoading], function () {
        if (!s.loading && !s.saving && !s.choiceLoading) return undefined;
        var timer = later(function () {
          s.loading = false; s.saving = false; s.choiceLoading = false; s.failed = true;
          s.message = ui('No server response. Refresh to check the current state.'); redraw();
        }, 15000);
        return function () { stopLater(timer); };
      });
      var page = s.page, selected = s.selected, draft = s.draft, filter = s.filter;
      var recipe = selected && selected.kind === 'recipe' ? draft : null;
      var originalRecipe = selected ? selected.originalRecipe : undefined;
      var missingReplacementPerk = !!recipe && recipe.replaceNativeConditions === true && !(recipe.gates && recipe.gates.length);
      var materials = recipe;
      var patchRecipe = function (patch) { s.draft = assign({}, recipe, patch); redraw(); };
      var patchMaterials = function (inputs) { s.draft = assign({}, materials, { inputs: inputs }); redraw(); };
      var pick = function (choice) {
        var picker = s.picker;
        if (!picker) return;
        var l = assign({}, s.labels); l[choice.desc] = choice.name; s.labels = l;
        if (picker.kind === 'station' && recipe) s.draft = assign({}, recipe, { station: choice.desc });
        else if (picker.output && recipe) s.draft = assign({}, recipe, { output: choice.desc });
        else if (materials && picker.index !== undefined) {
          s.draft = assign({}, materials, { inputs: materials.inputs.map(function (input, i) { return i === picker.index ? assign({}, input, { desc: choice.desc }) : input; }) });
        } else if (materials) s.draft = assign({}, materials, { inputs: materials.inputs.concat([{ desc: choice.desc, count: 1 }]) });
        s.picker = null; choiceRequest = '';
        s.choiceLoading = false;
        redraw();
      };
      var save = function (reset) {
        if (!selected || !page || s.saving || s.loading) return;
        if (originalRecipe && (reset || !page.originalRecipes)) return;
        if (!reset && (!validCraftingValue(selected.kind, draft) || (originalRecipe && recipe && recipe.count > 1000))) {
          s.failed = true; s.message = ui('Check the recipe. Use positive whole numbers for ingredient quantities and output counts.'); redraw(); return;
        }
        s.saving = true; s.message = ''; saveRequest = nextId(); rowRequest = saveRequest;
        var payload = { session: page.session, expectedRevision: page.revision, requestId: saveRequest,
          kind: selected.kind, desc: selected.desc, value: draft, reset: reset, filter: s.filter };
        if (originalRecipe && page.originalRecipes) {
          payload.originalRecipe = { id: originalRecipe.id, perk: s.draftPerk, session: page.originalRecipes.session, expectedRevision: page.originalRecipes.revision };
        }
        send('ownerPanelCraftingSave', payload);
        redraw();
      };
      var gateLabels = {};
      ((page && page.globals) || []).forEach(function (g) { gateLabels[g.desc] = g.name; });
      var perkLabels = {};
      ((originalRecipe && originalRecipe.perks) || []).forEach(function (p) { perkLabels[p.id] = p.name; });
      var name = function (desc) { return s.labels[desc] || gateLabels[desc] || desc; };
      var describe = function (kind, value, perk) {
        var v = value;
        var conditions = perk ? perkLabels[perk] || perk : v.gates === null ? ui('Mod conditions preserved')
          : (v.gates || []).length ? v.gates.map(name).join(' + ') : v.replaceNativeConditions ? ui('Choose perk') : ui('No perk requirement');
        return ui('{0} · {1} → {2} ×{3} · {4} · {5}', { 0: v.enabled ? ui('On') : ui('Off'),
          1: v.inputs.map(function (i) { return name(i.desc) + ' ×' + i.count; }).join(' + '), 2: name(v.output), 3: v.count, 4: name(v.station), 5: conditions });
      };
      var disabled = s.loading || s.saving;
      var total = (page && page.total) || 0;
      var history = !originalRecipe && selected && page ? (page.history || []).filter(function (item) { return item.desc === selected.desc && item.kind === selected.kind; }) : [];
      return h('div', { className: 'crafting-editor' },
        h('p', null, ui('Edit crafting recipes for the entire server.')),
        h('div', { className: 'ce-tabs', role: 'tablist', 'aria-label': ui('Editing section') },
          [['recipe', ui('Recipes')]].map(function (pair) {
            return h('button', { key: pair[0], role: 'tab', 'aria-selected': String(filter.kind === pair[0]), disabled: s.saving,
              onclick: function () { changeFilter({ kind: pair[0], profession: '', onlyAmmo: false }); } }, ui(pair[1]));
          })),
        h('div', { className: 'ce-filters' },
          h('input', { 'aria-label': ui('Search recipes'), placeholder: ui('Search name or record name'), value: filter.search, disabled: s.saving,
            oninput: function (e) { changeFilter({ search: e.target.value }); } }),
          filter.kind === 'recipe' && PanelSelect('ce-profession', { ariaLabel: ui('Profession'), placeholder: ui('All professions'), value: filter.profession,
            disabled: s.saving, options: [''].concat((page && page.professions) || []), labels: { '': ui('All professions') },
            onChange: function (profession) { changeFilter({ profession: profession }); } }),
          PanelSelect('ce-plugin', { ariaLabel: ui('Recipe source mod'), placeholder: ui('All mods'), value: filter.plugin, disabled: s.saving,
            options: [''].concat((page && page.plugins) || []), labels: { '': ui('All mods') }, onChange: function (plugin) { changeFilter({ plugin: plugin }); } }),
          filter.kind === 'recipe' && h('label', null, h('input', { type: 'checkbox', checked: filter.onlyAmmo, disabled: s.saving,
            onchange: function (e) { changeFilter({ onlyAmmo: !!e.target.checked }); } }), ' ', ui('Arrows and bolts')),
          h('label', null, h('input', { type: 'checkbox', checked: filter.onlyChanged, disabled: s.saving,
            onchange: function (e) { changeFilter({ onlyChanged: !!e.target.checked }); } }), ' ', ui('Modified')),
          h('button', { disabled: disabled, onclick: query }, ui('Refresh'))),
        s.message && h('div', { role: s.failed ? 'alert' : 'status', className: s.failed ? 'ce-error' : 'ce-success' }, s.message),
        h('div', { className: 'ce-layout' },
          h('div', { className: 'ce-list', 'aria-busy': String(s.loading) },
            h('p', null, s.loading ? ui('Loading…') : ui('{0} records', { 0: total })),
            page && (page.rows || []).map(function (row) {
              return h('button', { key: row.kind + ':' + row.desc, className: selected && selected.desc === row.desc && selected.kind === row.kind ? 'selected' : '',
                disabled: disabled, onclick: function () { choose(row); } },
                h('strong', null, row.name), h('small', null, row.profession || ui('Recipe'), row.overridden ? ui(' · Edited') : ''));
            }),
            page && !(page.rows || []).length && !s.loading && h('p', null, ui('No records match this filter.')),
            h('div', { className: 'ce-actions' },
              h('button', { disabled: disabled || !page || page.page === 0, onclick: function () { changePage(page.page - 1); } }, ui('Previous')),
              h('span', null, (((page && page.page) || 0) + 1) + ' / ' + Math.max(1, Math.ceil(total / CRAFTING_PAGE))),
              h('button', { disabled: disabled || !page || (page.page + 1) * CRAFTING_PAGE >= page.total, onclick: function () { changePage(page.page + 1); } }, ui('Next')))),
          selected && draft && h('div', { className: 'ce-editor' }, h('h3', null, selected.name), h('small', null, selected.editorId),
            h('fieldset', { disabled: disabled },
              recipe && h('label', null, h('input', { type: 'checkbox', checked: recipe.enabled, onchange: function (e) { patchRecipe({ enabled: !!e.target.checked }); } }),
                ' ', ui('Recipe enabled')),
              materials && [
                h('h4', null, ui('Materials')),
                materials.inputs.map(function (input, i) {
                  return h('div', { className: 'ce-ingredient', key: i },
                    h('button', { 'aria-label': ui('Material {0}', { 0: i + 1 }), onclick: function () { showPicker({ kind: 'item', index: i }); } }, name(input.desc)),
                    h('input', { 'aria-label': ui('Material {0} count', { 0: i + 1 }), type: 'number', min: '1', max: '100000', value: inputValue(input.count),
                      oninput: function (e) { patchMaterials(materials.inputs.map(function (item, index) { return index === i ? assign({}, item, { count: numberValue(e.target.value) }) : item; })); } }),
                    h('button', { 'aria-label': ui('Remove material {0}', { 0: i + 1 }), disabled: materials.inputs.length <= 1,
                      onclick: function () { patchMaterials(materials.inputs.filter(function (_, index) { return index !== i; })); } }, ui('Delete')));
                }),
                h('button', { disabled: materials.inputs.length >= 32, onclick: function () { showPicker({ kind: 'item' }); } }, ui('Add material'))
              ],
              recipe && [
                h('h4', null, ui('Crafting result')),
                h('div', { className: 'ce-ingredient' }, originalRecipe ? h('span', null, name(recipe.output))
                  : h('button', { onclick: function () { showPicker({ kind: 'item', output: true }); } }, name(recipe.output)),
                  h('input', { 'aria-label': ui('Output count'), type: 'number', min: '1', max: originalRecipe ? 1000 : 65535, value: inputValue(recipe.count),
                    oninput: function (e) { patchRecipe({ count: numberValue(e.target.value) }); } })),
                h('h4', null, ui('Crafting station')), h('button', { onclick: function () { showPicker({ kind: 'station' }); } }, name(recipe.station)),
                h('h4', null, ui('Required profession perks')),
                originalRecipe ? PanelSelect('ce-perk', { ariaLabel: ui('Required perk'), placeholder: ui('Choose perk'), value: s.draftPerk, disabled: disabled,
                  options: Object.keys(perkLabels), labels: perkLabels, onChange: function (v) { s.draftPerk = v; redraw(); } })
                : [
                  selected.canReplaceNativeConditions && (!selected.gateEditable || recipe.replaceNativeConditions) && h('label', null,
                    h('input', { type: 'checkbox', checked: recipe.replaceNativeConditions === true, onchange: function (e) {
                      patchRecipe(e.target.checked ? { replaceNativeConditions: true, gates: [] }
                        : { replaceNativeConditions: undefined, gates: selected.original.gates });
                    } }), ' ', ui('Replace original conditions')),
                  recipe.replaceNativeConditions && h('p', null, ui('Selected perks replace the mod conditions. Choose at least one perk.')),
                  !selected.gateEditable && !recipe.replaceNativeConditions ? h('p', null, ui('This recipe\'s complex mod conditions are preserved.')) : [
                    (recipe.gates || []).map(function (desc, index) {
                      return h('div', { className: 'ce-ingredient', key: index },
                        PanelSelect('ce-gate-' + index, { ariaLabel: ui('Required perk {0}', { 0: index + 1 }), placeholder: ui('Choose perk'), value: desc, disabled: disabled,
                          options: ((page && page.globals) || []).map(function (g) { return g.desc; }), labels: gateLabels,
                          onChange: function (next) { patchRecipe({ gates: (recipe.gates || []).map(function (gate, i) { return i === index ? next : gate; }) }); } }),
                        h('button', { onclick: function () { patchRecipe({ gates: recipe.gates.filter(function (_, i) { return index !== i; }) }); } }, ui('Remove')));
                    }),
                    h('button', { disabled: ((recipe.gates && recipe.gates.length) || 0) >= 16 || !((page && page.globals) || []).some(function (g) { return (recipe.gates || []).indexOf(g.desc) < 0; }),
                      onclick: function () {
                        var free = page.globals.filter(function (g) { return (recipe.gates || []).indexOf(g.desc) < 0; })[0];
                        patchRecipe({ gates: (recipe.gates || []).concat([free.desc]) });
                      } }, ui('Add perk requirement')),
                    !(recipe.gates && recipe.gates.length) && !recipe.replaceNativeConditions && h('p', null, ui('No perk required. Other crafting rules apply.'))
                  ]
                ]
              ],
              s.picker && h('div', { className: 'ce-picker' }, h('h4', null, s.picker.kind === 'station' ? ui('Choose station') : ui('Choose item')),
                h('input', { 'aria-label': ui('Search available items'), placeholder: ui('Name or record name'), value: s.choiceSearch,
                  oninput: function (e) { s.choiceSearch = e.target.value; redraw(); } }),
                h('button', { onclick: function () { s.picker = null; s.choiceLoading = false; choiceRequest = ''; redraw(); } }, ui('Close')),
                h('div', { 'aria-busy': String(s.choiceLoading) }, s.choiceLoading ? ui('Searching…') : s.choices.length ? s.choices.map(function (choice) {
                  return h('button', { key: choice.desc, onclick: function () { pick(choice); } }, choice.name, h('small', null, choice.editorId));
                }) : h('p', null, ui('No matching records found.'))))),
            h('div', { className: 'ce-compare' }, h('h4', null, ui('Change preview')),
              h('p', null, h('b', null, ui('Current:')), ' ', describe(selected.kind, selected.value, originalRecipe && originalRecipe.perk)),
              h('p', null, h('b', null, ui('New:')), ' ', describe(selected.kind, draft, originalRecipe ? s.draftPerk : undefined))),
            h('div', { className: 'ce-actions' },
              h('button', { disabled: disabled || missingReplacementPerk, onclick: function () { save(false); } }, s.saving ? ui('Saving…') : ui('Save and apply')),
              !originalRecipe && h('button', { disabled: disabled || !selected.overridden, onclick: function () { save(true); } }, ui('Restore mod value'))),
            // The package's line, with the house rule's one word changed: "everyone" for the word it bans.
            h('p', null, ui('Changes are sent to everyone. Close and reopen any crafting menu.')),
            selected.changedAt && h('small', null, ui('Last change: '), localTime(selected.changedAt), ' · ', String(selected.changedBy || '')),
            !originalRecipe && h('details', null, h('summary', null, ui('Change history')), history.map(function (item) {
              return h('div', { key: item.revision }, h('p', null, localTime(item.at) + ' · ' + item.by),
                h('button', { disabled: disabled, onclick: function () { s.draft = copy((item.before && item.before.value) || selected.original); redraw(); } },
                  ui('Load values from before this change')));
            })))));
    }
    return { panel: P, render: render, dirty: function () {
      return !!s.selected && !s.saving &&
        (JSON.stringify(s.selected.value) !== JSON.stringify(s.draft) ||
         (s.selected.originalRecipe && String(s.selected.originalRecipe.perk || '') !== String(s.draftPerk || '')));
    } };
  }

  var enginePanel = null, engineDrawing = false, engineDrawAgain = false;
  function unmountEngine() {
    if (enginePanel) unmountPanel(enginePanel.inst.panel);
    enginePanel = null; openSelect = ''; openSelectRoot = null;
  }
  function mountEngine(key) {
    if (enginePanel && enginePanel.key === key) {
      var oldNav = elBody.querySelector('.rule-subnav');
      var nextNav = ruleSubnav(key);
      if (oldNav) oldNav.remove();
      if (nextNav) elBody.insertBefore(nextNav,enginePanel.host);
      redraw(); return;
    }
    unmountEngine(); elBody.textContent = '';
    var subnav = ruleSubnav(key);
    if (subnav) elBody.appendChild(subnav);
    var host = el('div', 'op-root'); elBody.appendChild(host);
    var inst = key === 'crafting' ? CraftingEditorPanel() : key === 'equipment' ? EquipmentBalancePanel() : SpellDamagePanel();
    enginePanel = {key: key, inst: inst, host: host};
    redraw();
  }
  function redraw() {
    if (!shown || !enginePanel) return;
    if (engineDrawing) { engineDrawAgain = true; return; }
    engineDrawing = true;
    try {
      var draws = 0;
      do {
        engineDrawAgain = false;
        if (!enginePanel) break;
        layKids(enginePanel.host, [enginePanel.inst.render()]); runFx();
      } while (engineDrawAgain && ++draws < 25);
    } finally { engineDrawing = false; }
  }

  function drawLater(t) {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', String(t.label)));
    card.appendChild(el('div', 'desc', String(t.needs || 'Not ready yet.')));
    elBody.appendChild(card);
  }

  /*
    THE OFFICE TAB (#1638), which was the K panel's Office page until the
    Esc menu replaced it (Patrick, 14 Dec 2026). The code moved here as it
    was; what it says about the page is the tab now.

    Patrick, 4 Oct: no commands for things people do, and a Jarl and a
    steward are people. So the offices are buttons here, for anybody who
    holds one: the Jarl names and removes their hold's Court, Steward and
    Guards by picking somebody in the world, and a steward has Evict and the
    rent at the door they just opened, and their hold's board moved to where
    they stand. A steward no longer marks a container as a hold's box: the
    drop box on the board is the only one (#2298, Patrick, 15 Oct).

    THE OFFICES ARE DISCORD ROLES (#2551). Patrick, 15 Oct: a Jarl's hold is
    their "Jarl of <Hold>" role, and the Court, Steward and Guards are roles
    the Jarl gives. Nothing here takes an office or picks a hold. Name and
    Remove send /office <court|steward|guard> <hold> <id> (or -<id>); the
    server asks the site, the bot's account sets the role in Discord, and the
    page is written again once the game has read it back.

    EVERYTHING ON IT IS THE SERVER'S. Who holds what, who is in the world,
    the door are mine.officePage, and each button sends
    the server's own line through the chat line every panel uses, the way
    the property page's Stop does. The server checks it all again and
    answers in the chat, and writes the page again.

    A PERSON IS PICKED, NOT TYPED. Two characters can share a name, so a row
    carries the profile id the server sent with the name, and Name sends that
    id. The id is shown, small, so two of one name can be told apart.

    THE ONES THAT CANNOT BE PUT BACK ASK TWICE. Evict ends somebody's claim
    and moving a board leaves it wherever the steward is standing, so the
    first press says what a second press does, and the second sends it.
  */
  function officeSay(line) {
    if (window.thornswoodNet && window.thornswoodNet.say) window.thornswoodNet.say(line);
    status = 'Sent. The server answers in the chat.'; statusKind = '';
    drawFoot();
  }

  /*
    THE COMPANY'S TERMS, FOR STAFF (#512, #2695, Patrick, 18 Oct): the server
    proposes, staff confirm. The terms in force, the proposal waiting with
    each change, who proposed it and when, and every term to set and
    propose. Confirm asks twice. Everything here is the server's, under
    officePage.company, and the server checks staff again on every line.
  */
  function officeCompany(c) {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', 'The company\'s terms'));
    var fields = Array.isArray(c && c.fields) ? c.fields : [];
    card.appendChild(el('div', 'desc', (c && c.changed)
      ? 'Last changed ' + whenOpens(Number(c.changed.at) || 0) + '. Who changed it is in the staff log.'
      : 'These are the terms the company shipped with.'));
    var p = c && c.pending;
    if (p) {
      var list = (Array.isArray(p.changes) ? p.changes : []).map(function (ch) {
        return String(ch.label || ch.term) + ' from ' + String(ch.from) + ' to ' + String(ch.to);
      }).join('; ');
      officeRow(card, 'Proposed: ' + list, (p.by ? 'by ' + String(p.by) + ', ' : '') + whenOpens(Number(p.at) || 0), [
        officeButton('Confirm', '/companyterms confirm ' + String(Number(p.at) || 0), 'Press again to change the company\'s terms'),
        officeButton('Drop', '/companyterms drop ' + String(Number(p.at) || 0))
      ]);
      var keep = Number(p.openHaulsKeepTerms) || 0;
      card.appendChild(el('div', 'desc', keep + (keep === 1 ? ' open haul keeps' : ' open hauls keep') +
        ' the terms it was posted under.'));
    } else {
      card.appendChild(el('div', 'desc', 'Nothing is proposed.'));
    }
    var inputs = [];
    fields.forEach(function (f) {
      if (!f || typeof f.key !== 'string') return;
      var box;
      if (f.kind === 'choice') {
        box = document.createElement('select');
        (Array.isArray(f.choices) ? f.choices : []).forEach(function (ch) {
          var opt = document.createElement('option');
          opt.value = String(ch);
          opt.textContent = String(ch);
          if (String(ch) === String(f.value)) opt.selected = true;
          box.appendChild(opt);
        });
      } else {
        box = document.createElement('input');
        box.value = String(f.value);
        box.placeholder = f.kind === 'percent' ? 'percent' : 'gold';
      }
      box.setAttribute('aria-label', String(f.label || f.key));
      inputs.push({ f: f, box: box });
      officeRow(card, String(f.label || f.key), f.kind === 'percent' ? String(f.value) + '%' : String(f.value), [box]);
    });
    var send = officeButton('Propose', function () {
      var pairs = [];
      for (var i = 0; i < inputs.length; i++) {
        var f = inputs[i].f;
        var v = String(inputs[i].box.value || '').trim();
        if (f.kind !== 'choice' && !/^\d+$/.test(v)) {
          status = String(f.label || f.key) + ' is a whole number.'; statusKind = 'no';
          drawFoot();
          return '';
        }
        if (v !== String(f.value)) pairs.push(f.key + '=' + v);
      }
      if (!pairs.length) {
        status = 'Change a term first. Those are the terms in force.'; statusKind = 'no';
        drawFoot();
        return '';
      }
      return '/companyterms propose ' + pairs.join(' ');
    });
    officeRow(card, '', '', [send]);
    card.appendChild(el('div', 'desc', 'The terms change only when staff confirm a proposal here, and every press ' +
      'goes in the staff log with your name. Hauls already posted keep the terms they were posted under.'));
    return card;
  }

  var OFFICE_ARM_MS = 5000;
  var officeArmed = null;
  function resetOfficeArm() {
    if (officeArmed) { officeArmed.button.textContent = officeArmed.text; }
    officeArmed = null;
  }

  /* Only one Office action may await its second press, for five seconds. */
  function officeButton(text, line, twice) {
    var b = el('button', 'stop', text);
    b.onclick = function (ev) {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      var again = officeArmed && officeArmed.button === b && Date.now() < officeArmed.until;
      resetOfficeArm();
      if (twice && !again) {
        var armed = { button: b, text: text, until: Date.now() + OFFICE_ARM_MS };
        officeArmed = armed;
        b.textContent = twice;
        setTimeout(function () { if (officeArmed === armed) resetOfficeArm(); }, OFFICE_ARM_MS);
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

  /* A card saying an office this person holds, and what it lets them do. */
  function officeHeld(wrap, title, desc) {
    var card = el('div', 'card mine');
    var head = el('div', 'name', title);
    head.appendChild(el('span', 'tag', 'held'));
    card.appendChild(head);
    card.appendChild(el('div', 'desc', desc));
    wrap.appendChild(card);
    return card;
  }

  /*
    One office of the Jarl's hold: who holds it, with Remove, and the people
    in the world who do not, with Name. Remove takes the role in Discord, so
    it asks twice.
  */
  function officeGiven(wrap, hold, office, o) {
    var card = el('div', 'card');
    var role = String(o.role || office);
    card.appendChild(el('div', 'name', role));
    var holders = Array.isArray(o.holders) ? o.holders : [];
    if (!holders.length) card.appendChild(el('div', 'inn', 'Nobody holds it.'));
    holders.forEach(function (w) {
      var pid = Number(w.pid) || 0;
      // The character that holds it (#2551), or an account whose role gives it and none of whose characters holds it yet.
      var who = w.name ? String(w.name) : (w.was ? String(w.was) : 'Profile ' + pid);
      var extra = w.chosen === false ? 'no character holds it yet' : (w.name ? 'profile ' + pid : 'not in the world now');
      officeRow(card, who, extra,
        [officeButton('Remove', '/office ' + office + ' ' + hold + ' -' + pid, 'Press again to take ' + role + ' back')]);
    });
    var people = Array.isArray(o.people) ? o.people : [];
    card.appendChild(el('div', 'inn', people.length
      ? 'Name somebody from the people in the world now:'
      : 'Everybody in the world now holds it already, or nobody is in the world to name.'));
    people.forEach(function (p) {
      var pid = Number(p.pid) || 0;
      officeRow(card, String(p.name || 'somebody'), 'profile ' + pid,
        [officeButton('Name', '/office ' + office + ' ' + hold + ' ' + pid)]);
    });
    wrap.appendChild(card);
  }

  function drawOffice() {
    var o = officePage();
    if (!o) return;
    var wrap = el('div', 'cards');
    var list = function (x) { return Array.isArray(x) ? x : []; };
    var town = function (h) { return String((h && (h.where || h.hold)) || ''); };

    // The Jarl of a hold (#2551): from their Jarl role, with its three offices.
    list(o.jarls).forEach(function (j) {
      var where = town(j);
      officeHeld(wrap, 'Jarl of ' + where, 'This character is Jarl of ' + where + ', by your Discord role. You name and ' +
        'remove its Court, its Steward and its Guards here, and the same roles change in Discord. The office is ' +
        'this character\'s; your other characters are ordinary.');
      var offices = (j && j.offices) || {};
      ['court', 'steward', 'guard'].forEach(function (k) {
        if (offices[k]) officeGiven(wrap, String(j.hold), k, offices[k]);
      });
    });

    // An office this account's role gives that this character does not hold
    // (#2551, Patrick, 16 Oct: an office is one character's). Hold it here.
    list(o.toHold).forEach(function (t) {
      var card = el('div', 'card');
      card.appendChild(el('div', 'name', String(t.role || t.office)));
      card.appendChild(el('div', 'desc', (t.by
        ? 'Your account holds the ' + String(t.role) + ' role, and ' + String(t.by) + ', another of your characters, holds the office.'
        : 'Your account holds the ' + String(t.role) + ' role, and none of your characters holds the office yet.') +
        ' One character holds it. Press Hold it here to make it this one.'));
      officeRow(card, '', '', [officeButton('Hold it here', '/office hold ' + String(t.office) + ' ' + String(t.hold),
        'Press again to hold ' + String(t.role) + ' with this character')]);
      wrap.appendChild(card);
    });

    // A Jarl role another account holds too: neither acts (Patrick, 15 Oct).
    list(o.clash).forEach(function (c) {
      var card = el('div', 'card');
      card.appendChild(el('div', 'name', 'Jarl of ' + town(c) + ', held twice'));
      card.appendChild(el('div', 'desc', 'Another Discord account holds the Jarl of ' + town(c) + ' role too, so neither ' +
        'of you acts as Jarl until staff take it from all but one. Staff have been told.'));
      wrap.appendChild(card);
    });

    list(o.stewardOf).forEach(function (h) {
      var fares=el('div','card');
      fares.appendChild(el('div','name',town(h)+' carriage fares'));
      officeRow(fares,'','',[officeButton('Set fares','/ride steward '+String(h.hold))]);
      wrap.appendChild(fares);
      officeHeld(wrap, 'Steward of ' + town(h), 'The Jarl of ' + town(h) + ' made you its Steward. You end claims and ' +
        'set rent at a door, move ' + town(h) + '\'s notice board, and take anything out of its drop box.');
    });
    list(o.courtOf).forEach(function (h) {
      officeHeld(wrap, town(h) + ' Court', 'The Jarl of ' + town(h) + ' named you to its Court. You take anything ' +
        'out of ' + town(h) + '\'s drop box and read its records.');
    });
    list(o.guardOf).forEach(function (h) {
      officeHeld(wrap, 'Guard of ' + town(h), 'The Jarl of ' + town(h) + ' named you a guard. Every cell of ' +
        String(h.jail || 'the jail') + ' opens for you, and the lock key at a cell door locks or unlocks it for ' +
        'everybody else. At ' + town(h) + '\'s notice board you can take down any post, and you take anything out ' +
        'of its drop box.');
    });

    // Staff (#2551, Patrick, 17 Oct): no office, and the door card at any building.
    if (o.staff && !(character && !character.creating)) {
      officeHeld(wrap, 'Staff', 'Staff hold no office, but you end claims and set rent at any building, in any ' +
        'hold or none. At a building whose hold you do not keep you act as staff, and every press goes in the ' +
        'staff log with your name.');
    }
    // Where the world is, for staff (#513): propose, confirm and drop a move.
    var legacy = !(character && !character.creating);
    if (legacy && o.world) wrap.appendChild(officeWorld(o.world));
    if (o.steward || (legacy && o.staff)) wrap.appendChild(officeDoor(o.door));
    if(o.steward&&o.buildings)wrap.appendChild(claimsList(o,false));
    // The trade ships' ports and routes (#2700), staff only, while the ships are on.
    if (legacy && o.ships) wrap.appendChild(officeShips());
    if (legacy && o.staff) {
      var transport=el('div','card');
      transport.appendChild(el('div','name','Carriages and ferries'));
      officeRow(transport,'','',[officeButton('Fares and drivers','/ride staff all')]);
      wrap.appendChild(transport);
    }
    // The trade carts' stops and roads (#3158), staff only, while the carts are on.
    if (legacy && o.carts) wrap.appendChild(officeCarts());
    if (o.steward) wrap.appendChild(officeBoards(o.boards,!!o.staff));
    if(Array.isArray(o.jails))wrap.appendChild(officeJails(o.jails));
    if(Array.isArray(o.courtBoxes))wrap.appendChild(officeCourtBoxes(o.courtBoxes));
    // The company's terms, for staff (#512, #2695): propose, confirm and drop.
    if (legacy && o.company) wrap.appendChild(officeCompany(o.company));
    // The crafting tools, for staff (#3167): ranks, a stuck recipe, and giving back what was lost.
    if (legacy && o.craft) officeCraft(wrap, o.craft);
    // Who is down, for staff (#6409): stand up, the wake, the clock, and the minutes.
    downClocks = [];
    if (legacy && o.down) officeDown(wrap, o.down);
    elBody.appendChild(wrap);
  }

  /*
    WHO IS DOWN, FOR STAFF (#6409): everybody down in the world now, where,
    the time left or who holds the clock, and whether the world or a person
    put them down. Stand up, Wake now (asked twice) and Hold the clock or
    Let the clock run, never on yourself; and the downed minutes for the
    next person to go down, a setting the server keeps. Everything here is
    the server's, under officePage.down, and the server checks staff again
    on every line. left is counted here from when the view arrived (downAt).
  */
  var downClocks = [];   // [{ el, until }], the times left drawn now, counted every second
  var downAt = 0;        // when the view with the times left arrived, on this machine's clock
  function downClock(ms) {
    var secs = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(secs / 60), r = secs % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }
  function countDownClocks() {
    var now = Date.now();
    downClocks.forEach(function (c) { c.el.textContent = ' ' + downClock(c.until - now) + ' left.'; });
    if (shown && root) {
      var ages=root.querySelectorAll('[data-office-door-age]');
      Array.prototype.forEach.call(ages,function(label){
        label.textContent='You opened its door '+downClock(Math.floor((now-Number(label.getAttribute('data-office-door-age')))/1000)*1000)+' ago.';
      });
    }
  }
  if (typeof setInterval === 'function') setInterval(countDownClocks, 1000);

  function officeDown(wrap, d) {
    if(d.canProgression!==false){
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', 'Who is down'));
    card.appendChild(el('div', 'desc', 'Everybody down in the world now. When a person put somebody down, their clock is ' +
      'when the question is asked: hold it while you ask, then stand them up or let the wake happen. Silence is the ' +
      'temple. Every press goes in the staff log with your name.'));
    var people = Array.isArray(d.people) ? d.people : [];
    if (!people.length) card.appendChild(el('div', 'inn', 'Nobody is down now.'));
    people.forEach(function (p) {
      var pid = Number(p.pid) || 0;
      var who = String(p.name || 'somebody');
      var extra = 'at ' + String(p.where || 'somewhere unknown') + ', put down by ' + String(p.by || 'the world') + '.';
      var buttons = [];
      if (!p.self) {
        if (Number.isFinite(d.seconds)) {
          var up = officeButton('Stand up', function () {
            reasonAction('Stand up ' + who, function (reason) { officeSay('/downstaff up ' + pid + ' ' + reason); });
            return '';
          });
          buttons.push(up);
        } else {
          buttons.push(officeButton('Stand up', '/downstaff up ' + pid, 'Press again to stand ' + who + ' up'));
        }
        buttons.push(officeButton('Wake now', '/downstaff wake ' + pid, 'Press again to wake ' + who + ' at the temple'));
        buttons.push(p.held ? officeButton('Let the clock run', '/downstaff run ' + pid)
                            : officeButton('Hold the clock', '/downstaff hold ' + pid));
      }
      var row = officeRow(card, who, extra, buttons);
      // The time left, or who holds the clock, beside the name, before the buttons.
      var said = row.children[0];
      if (p.held) {
        said.appendChild(el('span', 'dim', ' Clock held at ' + downClock(Number(p.left) || 0) +
          (p.heldBy ? ' by ' + String(p.heldBy) : '') + '.'));
      } else {
        var left = el('span', 'dim', '');
        said.appendChild(left);
        downClocks.push({ el: left, until: (downAt || Date.now()) + (Number(p.left) || 0) });
      }
      if (p.self) said.appendChild(el('span', 'dim', ' You: another staff member settles your down.'));
    });
    countDownClocks();
    wrap.appendChild(card);

    }
    if(d.canRules===false)return;
    var mc = el('div', 'card');
    if (Number.isFinite(d.seconds)) {
      var minSeconds = Number(d.leastSeconds) || 10, maxSeconds = Number(d.mostSeconds) || 1800;
      mc.appendChild(el('div', 'name', 'The downed clock'));
      mc.appendChild(el('div', 'desc', 'The next person to go down has ' + downClock(d.seconds * 1000) +
        ' before waking. Anybody down now keeps their clock. Set between ' + downClock(minSeconds * 1000) +
        ' and ' + downClock(maxSeconds * 1000) + '.'));
      var minuteBox = document.createElement('input'), secondBox = document.createElement('input');
      minuteBox.type = secondBox.type = 'number';
      minuteBox.min = secondBox.min = '0'; minuteBox.max = String(Math.floor(maxSeconds / 60)); secondBox.max = '59';
      minuteBox.step = secondBox.step = '1';
      minuteBox.value = String(Math.floor(d.seconds / 60)); secondBox.value = String(d.seconds % 60);
      minuteBox.setAttribute('aria-label', 'Downed minutes'); secondBox.setAttribute('aria-label', 'Downed seconds');
      var save = officeButton('Set', function () {
        var m = Number(minuteBox.value), sec = Number(secondBox.value), total = m * 60 + sec;
        if (minuteBox.value === '' || secondBox.value === '' || !Number.isInteger(m) || m < 0 ||
            !Number.isInteger(sec) || sec < 0 || sec > 59 || total < minSeconds || total > maxSeconds) {
          status = 'Enter a time between ' + downClock(minSeconds * 1000) + ' and ' + downClock(maxSeconds * 1000) + ', with seconds from 0 to 59.';
          statusKind = 'no'; drawFoot(); return '';
        }
        return '/downstaff seconds ' + total;
      });
      minuteBox.onkeydown = secondBox.onkeydown = function (ev) { if (ev && ev.key === 'Enter') save.onclick(ev); };
      var minuteLabel = el('label', '', 'Minutes '); minuteLabel.appendChild(minuteBox);
      var secondLabel = el('label', '', 'Seconds '); secondLabel.appendChild(secondBox);
      officeRow(mc, '', '', [minuteLabel, secondLabel, save]);
      wrap.appendChild(mc);
      return;
    }
    var least = Number(d.least) || 1, most = Number(d.most) || 30;
    mc.appendChild(el('div', 'name', 'The downed clock'));
    mc.appendChild(el('div', 'desc', 'Somebody who goes down has ' + (Number(d.minutes) || 0) +
      (Number(d.minutes) === 1 ? ' minute' : ' minutes') + ' before they wake at the temple. A change here is for the ' +
      'next person to go down; anybody down now keeps their clock. The server keeps it, with no release. ' +
      least + ' to ' + most + ' minutes.'));
    var mins = document.createElement('input');
    mins.setAttribute('aria-label', 'Downed minutes');
    mins.placeholder = 'minutes';
    var setMins = officeButton('Set', function () {
      var n = Number(String(mins.value || '').trim());
      if (!(n >= least && n <= most) || Math.floor(n) !== n) {
        status = 'The downed clock is a whole number of minutes from ' + least + ' to ' + most + '.'; statusKind = 'no';
        drawFoot();
        return '';
      }
      return '/downstaff minutes ' + n;
    });
    mins.onkeydown = function (ev) { if (ev && ev.key === 'Enter') setMins.onclick(ev); };
    officeRow(mc, '', '', [mins, setMins]);
    wrap.appendChild(mc);
  }

  /*
    THE CRAFTING TOOLS, FOR STAFF (#3167, Patrick, 22 Oct: on the Office
    page, not commands). Pick somebody in the world, then their ranks with
    Raise, a recipe check that says why a recipe is stuck, and Give back.
    Everything here is the server's, under officePage.craft, and the server
    checks staff again on every line. Raise and Give back ask twice, and
    neither is offered on yourself: another staff member does it.
  */
  function officeCraft(wrap, c) {
    var them = c && c.them;
    var people = Array.isArray(c && c.people) ? c.people : [];
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', them ? 'Crafting: ' + String(them.name) : 'Crafting'));
    if (!them) {
      card.appendChild(el('div', 'desc', 'Pick somebody in the world to see their ranks, check a recipe they cannot ' +
        'make, or give back something they lost. Every change goes in the staff log with your name.'));
      if (!people.length) card.appendChild(el('div', 'inn', 'Nobody is in the world to pick.'));
      people.forEach(function (p) {
        officeRow(card, String(p.name || 'somebody'), 'profile ' + (Number(p.pid) || 0),
          [officeButton('Pick', '/craftstaff pick ' + (Number(p.pid) || 0))]);
      });
      wrap.appendChild(card);
      return;
    }
    var pid = Number(them.pid) || 0;
    var who = String(them.name || 'them');
    officeRow(card, 'Profile ' + pid, them.self ? 'you: check only, another staff member changes you' : '',
      [officeButton('Pick somebody else', '/craftstaff pick -')]);
    wrap.appendChild(card);

    if(c.canProgression!==false){
    // Ranks: one step up through the rulebook, or the rulebook's reason it will not.
    var ranks = el('div', 'card');
    ranks.appendChild(el('div', 'name', 'Ranks'));
    var list = Array.isArray(them.ranks) ? them.ranks : [];
    ranks.appendChild(el('div', 'desc', list.length
      ? 'A raise is one rank, and gives what a rank always gives: a skill point, and a spell point for a mage\'s ' +
        'school or an Enchanter\'s staff spells. Their count toward the next rank starts again at 0.'
      : who + ' has no class, profession or school yet.'));
    list.forEach(function (k) {
      var name = String(k.name || k.key);
      var rank = cap(k.rank);
      var at = Number(k.need) > 0 ? rank + ', ' + (Number(k.work) || 0) + ' of ' + Number(k.need) + ' toward ' + cap(k.next || '') : rank;
      var buttons = [];
      if (k.next && !them.self) {
        buttons.push(officeButton('Raise to ' + cap(k.next), '/craftstaff raise ' + pid + ' ' + String(k.key),
          'Press again to make ' + who + ' ' + cap(k.next) + ' in ' + name));
      }
      var row = officeRow(ranks, name, at, buttons);
      if (!k.next && k.why) row.appendChild(el('span', 'dim', ' ' + String(k.why) + '.'));
    });
    wrap.appendChild(ranks);

    // A recipe: what the craft gate says, and what their game was handed.
    var rc = el('div', 'card');
    rc.appendChild(el('div', 'name', 'Owned recipes and kept smelts'));
    rc.appendChild(el('div', 'desc', 'This check searches only profession-owned recipes and the kept smelting recipes. ' +
      'Unowned recipes are outside this check. Type part of the name of what it makes. For a match, the server says whether ' + who +
      ' may make it, and why not, and whether their game lists it.'));
    var ask = document.createElement('input');
    ask.setAttribute('aria-label', 'Owned recipe or kept smelt output name');
    ask.placeholder = 'owned recipe output';
    var check = officeButton('Check', function () {
      var w = String(ask.value || '').trim();
      if (!w) { status = 'Type part of the name of what the recipe makes.'; statusKind = 'no'; drawFoot(); return ''; }
      return '/craftstaff recipe ' + pid + ' ' + w;
    });
    ask.onkeydown = function (ev) { if (ev && ev.key === 'Enter') check.onclick(ev); };
    officeRow(rc, '', '', [ask, check]);
    var ch = them.check;
    if (ch) {
      var rows = Array.isArray(ch.rows) ? ch.rows : [];
      if (!rows.length) rc.appendChild(el('div', 'inn', 'This check found no owned recipe or kept smelt making ' + String(ch.want) + '. Unowned recipes are outside this check.'));
      var stale = false;
      rows.forEach(function (x) {
        var what = x.half ? String(x.half) + (x.rank ? ', ' + cap(x.rank) : '') : '';
        var said;
        if (!x.may) said = String(x.why);
        else if (x.stale) said = 'They may make it, but their game was handed it as one to leave off the benches.';
        else if (x.asks) said = 'They may make it, and the server lists it. The game\'s own recipe asks for something first ' +
          '(a perk, an item or a spell), so the bench leaves it out until they have that.';
        else said = 'They may make it, and the server lists it for them.';
        if (!x.may && x.stale) said += ' Their game still lists it, from an older answer.';
        if (x.stale) stale = true;
        var row = officeRow(rc, String(x.name), what, []);
        row.appendChild(el('span', 'dim', ' ' + said));
      });
      if (ch.more) rc.appendChild(el('div', 'inn', 'More recipes than these match. Type more of the name.'));
      if (stale) {
        rc.appendChild(el('div', 'desc', 'Their game has an older answer than the craft gate gives now. Hand it the list, ' +
          'and say in the dev channel what changed for them just before: nothing should leave it old.'));
        officeRow(rc, '', '', [officeButton('Hand their game the list', '/craftstaff recipes ' + pid)]);
      }
    }
    wrap.appendChild(rc);

    }
    // Give back: nothing records what somebody lost, so the reason is the record.
    if (them.self||c.canItems===false) return;
    var gb = el('div', 'card');
    gb.appendChild(el('div', 'name', 'Give back'));
    gb.appendChild(el('div', 'desc', 'Nothing records what somebody lost, so you go on what they and the logs say. Name ' +
      'the item, how many, and why: the reason goes in the staff log with your name, and ' + who + ' is told.'));
    var item = document.createElement('input');
    item.setAttribute('aria-label', 'Item to give back');
    item.placeholder = 'Search name or form ID';
    var search=officeButton('Search',function(){return '/craftstaff items '+pid+' '+String(item.value||'').trim();});
    var result=them.itemSearch;
    if(result&&result.query)item.value=result.query;
    item.onkeydown=function(ev){if(ev&&ev.key==='Enter')search.onclick(ev);};
    var matches=el('div','card');
    if(result&&Array.isArray(result.rows)){
      if(!result.rows.length)matches.appendChild(el('div','desc','No items found. Try a more specific name or ID.'));
      result.rows.forEach(function(row){
        var pick=el('button','tsbtn','Select');pick.onclick=function(){item.value=String(row.desc);};
        officeRow(matches,row.name,row.desc,[pick]);
      });
    }
    var count = document.createElement('input');
    count.setAttribute('aria-label', 'Count to give back');
    count.placeholder = 'how many';
    var why = document.createElement('input');
    why.setAttribute('aria-label', 'Reason for giving items back');
    why.placeholder = 'why: what they lost, and how';
    var give = officeButton('Give back', function () {
      var n = Number(String(count.value || '').trim());
      var thing = String(item.value || '').trim();
      var because = String(why.value || '').replace(/\|/g, ' ').trim();
      var no = !thing ? 'Name the item to give back.'
        : (!(n > 0) || Math.floor(n) !== n || n > 1000) ? 'How many is a whole number from 1 to 1000.'
        : !because ? 'Say why: what they lost, and how.' : '';
      if (no) { status = no; statusKind = 'no'; drawFoot(); return ''; }
      return '/craftstaff give ' + pid + ' ' + n + ' ' + thing.replace(/\|/g, ' ') + ' | ' + because;
    }, 'Press again to give it back to ' + who);
    officeRow(gb, '', '', [item,search,count]);
    if(result)gb.appendChild(matches);
    officeRow(gb, '', '', [why, give]);
    wrap.appendChild(gb);
  }

  /* The trade ships' staff panel (#2700): ports, routes and ships, a draft staff confirm. */
  function officeShips() {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', 'Trade ships'));
    card.appendChild(el('div', 'desc', 'The ports, routes and ships. Open a crate at a dock within a minute before, to make it a port. ' +
      'Every edit is a draft, and nothing changes until you confirm what the server proposes.'));
    officeRow(card, '', '', [officeButton('Ports and routes', '/ship staff')]);
    return card;
  }

  /* The trade carts' staff panel (#3158): cart stops, roads and carts, a draft staff confirm. */
  function officeCarts() {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', 'Trade carts'));
    card.appendChild(el('div', 'desc', 'The cart stops, the roads between them, and the carts. Open a crate at a stop within a minute ' +
      'before, to make it a cart stop. A road\'s minutes are the least a loaded cart takes on it. Every edit is a draft, and ' +
      'nothing changes until you confirm what the server proposes.'));
    officeRow(card, '', '', [officeButton('Cart stops and roads', '/cart staff')]);
    return card;
  }

  /* The door the steward opened in the last minute: evict, and the rent. */
  function officeDoor(d) {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', d ? String(d.name || 'This building') : 'At a door'));
    if (!d) {
      card.appendChild(el('div', 'desc', 'Open the door of a building, then open this page within a minute, to end a claim on it or set its rent.'));
      return card;
    }
    if (Number.isFinite(d.openedAge)) {
      var age=el('div','dim','You opened its door '+downClock(Math.floor(d.openedAge/1000)*1000)+' ago.');
      age.setAttribute('data-office-door-age',String((downAt||Date.now())-d.openedAge));
      card.appendChild(age);
    }
    var r = d.rent;
    // Who owes rent here: the holder, and anybody who held it before (#3893).
    var owing = Array.isArray(d.owing) ? d.owing : [];
    card.appendChild(el('div', 'desc', (d.by ? 'Held by ' + d.by + '. ' : 'Nobody holds it. ') +
      ((d.ours||d.staff) ? (r ? 'Rent ' + r.amount + ' gold every ' + r.every + ' days, ' + r.owed + ' owed.' : 'No rent on it.') : '')));
    // A steward settles only their own hold's buildings (#2551); the server says whose this one is.
    // Staff settle any building, as staff, and the server logs it.
    if (d.staff) {
      card.appendChild(el('div', 'desc', (d.where ? 'It answers to ' + String(d.where) + '. ' : 'It answers to no hold. ') +
        'You act as staff here: what you press goes in the staff log with your name.'));
    } else if (!d.ours) {
      card.appendChild(el('div', 'desc', d.where
        ? 'It answers to ' + String(d.where) + '. Only the Steward of ' + String(d.where) + ' or its Jarl ends a claim or sets rent here.'
        : 'It answers to no hold the server knows, so no steward ends a claim or sets rent here.'));
      return card;
    }
    // Rent handed over in person (#3895): Rent paid beside each who owes, the clock untouched.
    owing.forEach(function (o) { officeRow(card, String(o.name || 'somebody'), rentOwedText(o), rentPaidButtons(o)); });
    if (!d.by) {
      // A free building, granted to somebody in the world (#6894): it is theirs
      // beside the one property they claim themselves.
      var grant = Array.isArray(d.grant) ? d.grant : [];
      if (grant.length) {
        card.appendChild(el('div', 'desc', 'Grant it to somebody in the world. It is theirs beside the one property they claim themselves.'));
        grant.forEach(function (p) {
          officeRow(card, String(p.name || 'somebody'), '', [officeButton('Grant', '/office grant ' + (Number(p.pid) || 0),
            'Press again to grant ' + String(d.name || 'it') + ' to ' + String(p.name || 'them'))]);
        });
      }
      return card;
    }
    officeRow(card, '', '', [officeButton('Evict', '/evict', 'Press again to end ' + d.by + '\'s claim')]);
    var input = document.createElement('input');
    input.setAttribute('aria-label', 'Weekly rent in gold');
    input.placeholder = 'gold';
    var set = officeButton('Set rent', function () {
      var n = Number(String(input.value || '').trim());
      if (!(n > 0) || Math.floor(n) !== n) {
        status = 'The rent is a whole number of gold above 0.'; statusKind = 'no';
        drawFoot();
        return '';
      }
      return '/rent ' + n;
    });
    input.onkeydown = function (ev) { if (ev && ev.key === 'Enter') set.onclick(ev); };
    var buttons = [input, set];
    if (r) buttons.push(officeButton('No rent', '/rent -'));
    officeRow(card, 'Rent every 7 days', '', buttons);
    return card;
  }

  function rentOwedText(o) {
    return (Number(o.owed) || 0) + ' gold owed' + (o.holds ? '' : ', from when they held it');
  }

  /* An amount and Rent paid, for gold of rent somebody handed the steward (#3895). */
  function rentPaidButtons(o) {
    var input = document.createElement('input');
    input.setAttribute('aria-label', 'Rent paid in gold');
    input.placeholder = String(Number(o.owed) || 0);
    var paid = officeButton('Rent paid', function () {
      var raw = String(input.value || '').trim();
      var n = raw ? Number(raw) : (Number(o.owed) || 0);
      if (!(n > 0) || Math.floor(n) !== n) {
        status = 'Say how much gold was paid, as a whole number above 0.'; statusKind = 'no';
        drawFoot();
        return '';
      }
      return '/rent paid ' + (Number(o.pid) || 0) + ' ' + n;
    });
    input.onkeydown = function (ev) { if (ev && ev.key === 'Enter') paid.onclick(ev); };
    return [input, paid];
  }

  /*
    THE WORLD, FOR STAFF (#513, Patrick, 17 Oct): server proposes, staff
    confirm. Where the world is, with its force when the stage names one and
    when it got there, the proposal waiting with when it was made and who
    made it while the server remembers (#2860: who moved the world is in the
    staff log, not here), and a button for every other stage to propose it. Confirm asks twice, because it moves the world for
    everybody. Everything here is the server's, under officePage.world, and
    the server checks staff again on every line.
  */
  var warSelection = '';
  var warDraft = null;
  function officeWorld(w) {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', 'War stages'));
    var st = (w && w.stage) || {};
    var revision = w && w.catalogueRevision;
    var rows = w && Array.isArray(w.stages) ? w.stages : [];
    var selected = rows.find(function (row) { return row.id === warSelection; }) || rows.find(function (row) { return row.id === st.id; });
    card.appendChild(el('div', 'desc', 'Now: ' + String(st.name || st.id || '-') + (st.since ? ' · ' + whenOpens(Number(st.since)) : '')));
    if (w && w.catalogueError) card.appendChild(el('div', 'desc', w.catalogueError));
    var controls = el('div', 'row');
    rows.forEach(function (row) {
      var pick = el('button', 'tsbtn' + (selected && selected.id === row.id ? ' primary' : ''), row.name + (row.id === st.id ? ' · Now' : ''));
      pick.onclick = function () { whenLeave(function () { warSelection = row.id; warDraft = null; draw(true); }); };
      controls.appendChild(pick);
    });
    var canEdit = Number.isSafeInteger(revision) && !w.catalogueError;
    var add = el('button', 'tsbtn', 'Add a stage');
    add.disabled = !canEdit || !!warDraft;
    add.onclick = function () { warDraft = { revision:revision, action:'add', id:'', name:'', text:'', force:'' }; draw(true); };
    controls.appendChild(add); card.appendChild(controls);
    if (selected) {
      card.appendChild(el('div', 'name', selected.name));
      card.appendChild(el('div', 'desc', selected.text || ''));
      if (selected.force) officeRow(card, 'Force', selected.force, []);
      var edit = el('button', 'tsbtn', 'Edit'); edit.disabled = !canEdit || !!warDraft;
      edit.onclick = function () { warDraft = {revision:revision, action:'edit', id:selected.id, name:selected.name, text:selected.text || '', force:selected.force || ''}; draw(true); };
      var actions = [edit];
      if (selected.id !== st.id) actions.unshift(officeButton('Propose stage', '/world propose ' + selected.id));
      var remove = officeButton('Delete', '/world catalogue delete ' + revision + ' ' + selected.id, 'Confirm delete');
      remove.disabled = !canEdit || !selected.removable || !!warDraft;
      actions.push(remove); officeRow(card, '', '', actions);
    }
    if (warDraft) {
      var d = warDraft;
      if (d.revision !== revision) {
        warDraft = null;
        card.appendChild(el('div', 'desc', 'Stage list changed. Open the editor again.'));
      } else {
        [['id','ID',32],['name','Name',60],['text','Text',300],['force','Force',80]].forEach(function (spec) {
          var input = el(spec[0] === 'text' ? 'textarea' : 'input', 'tsinput');
          input.value = d[spec[0]]; input.maxLength = spec[2]; input.disabled = spec[0] === 'id' && d.action === 'edit';
          input.setAttribute('aria-label',spec[1]); input.oninput = function () { d[spec[0]] = input.value; };
          officeRow(card,spec[1],'',[input]);
        });
        var save = el('button','tsbtn primary','Save');
        save.onclick = function () {
          if (!/^[a-z0-9-]{1,32}$/.test(d.id) || !d.name.trim() || !d.text.trim()) { status = 'Enter an ID, name and text.'; drawFoot(); return; }
          officeSay('/world catalogue ' + d.action + ' ' + d.revision + ' ' + d.id + ' ' + encodeURIComponent(JSON.stringify({name:d.name,text:d.text,force:d.force})));
          warSelection = d.id; warDraft = null;
        };
        var cancel = el('button','tsbtn','Cancel'); cancel.onclick = function () { warDraft = null; draw(true); };
        officeRow(card,'','',[save,cancel]);
      }
    }
    var p = w && w.pending;
    if (p) {
      var pname = String(p.name || p.id);
      officeRow(card, 'Proposed: ' + pname + (p.force ? ' (' + String(p.force) + ')' : ''), (p.by ? 'by ' + String(p.by) + ', ' : '') + whenOpens(Number(p.at) || 0), [
        officeButton('Confirm', '/world confirm ' + String(p.id) + ' ' + String(Number(p.at) || 0), 'Press again to move the world to ' + pname + (p.notice ? ' and put up its notice' : '')),
        officeButton('Drop', '/world drop ' + String(Number(p.at) || 0))
      ]);
    }
    return card;
  }

  /* Place the server-owned board and its drop box together, at the actor. */
  var boardPlacement=null;
  function officeBoards(boards,staff){
    var card=el('div','card');card.appendChild(el('div','name','The notice boards'));
    card.appendChild(el('div','desc','Stand where the board should go. Choose its town, then set the rotation.'));
    (Array.isArray(boards)?boards:[]).forEach(function(h){
      var where=String(h.where||h.hold), row=officeRow(card,where,h.posts===undefined?'':h.posts+' posts up',[]);
      var start=el('button','tsbtn','Move it here');start.onclick=function(){
        boardPlacement={hold:String(h.hold),where:where,rotation:0,staff:staff};draw(true);
      };row.appendChild(start);
      if(boardPlacement&&boardPlacement.hold===String(h.hold)){
        var placement=boardPlacement;
        card.appendChild(el('div','desc','Rotation: '+placement.rotation+'°'));
        var tools=el('div','row');
        [['Z −5°',-5],['X 180°',180],['C +5°',5]].forEach(function(spec){
          var button=el('button','tsbtn',spec[0]);button.onclick=function(){turnBoard(spec[1]);};tools.appendChild(button);
        });
        var set=el('button','tsbtn primary','Enter · Set');set.onclick=setBoardPosition;
        var cancel=el('button','tsbtn','Cancel');cancel.onclick=function(){boardPlacement=null;draw(true);};
        tools.appendChild(set);tools.appendChild(cancel);card.appendChild(tools);
      }
    });
    return card;
  }
  function turnBoard(amount){
    if(!boardPlacement)return;
    boardPlacement.rotation=((boardPlacement.rotation+amount)%360+360)%360;draw(true);
  }
  function setBoardPosition(){
    if(!boardPlacement)return;
    var placement=boardPlacement;
    var send=function(reason){boardPlacement=null;officeSay('/board move '+placement.hold+' '+placement.rotation+(reason?' '+reason:''));draw(true);};
    if(placement.staff)reasonAction('Move '+placement.where+' board',send);
    else send('');
  }

  var jailClockTimer=0;
  function officeJails(jails){
    var card=el('div','card');card.appendChild(el('div','name','Jail ledger'));
    var clocks=[];
    jails.forEach(function(jail){
      card.appendChild(el('div','name',jail.where));
      card.appendChild(el('div','desc',jail.people.length?'In the jail: '+jail.people.join(', '):'No characters currently in this jail.'));
      jail.cells.forEach(function(cell){
        var row=officeRow(card,cell.name,cell.locked?'Locked':'Unlocked',[]);
        if(cell.locked){var clock=el('span','dim',cell.lockedAt?'':' · Lock time unknown');row.appendChild(clock);if(cell.lockedAt)clocks.push({node:clock,at:cell.lockedAt});}
        if(jail.canLock){
          var action=officeButton(cell.locked?'Unlock':'Lock','/jailoffice '+(cell.locked?'unlock':'lock')+' '+cell.id);
          action.disabled=!cell.canLock;if(action.disabled)action.title='Stand within 15 m of this cell.';row.appendChild(action);
        }
      });
    });
    function tick(){clocks.forEach(function(c){var seconds=Math.max(0,Math.floor((Date.now()-c.at)/1000));c.node.textContent=' · Locked for '+Math.floor(seconds/60)+'m '+seconds%60+'s';});}
    tick();if(jailClockTimer&&typeof clearInterval==='function')clearInterval(jailClockTimer);if(clocks.length&&typeof setInterval==='function')jailClockTimer=setInterval(tick,1000);
    return card;
  }
  function officeCourtBoxes(boxes){
    var card=el('div','card');card.appendChild(el('div','name','Court drop boxes'));
    boxes.forEach(function(box){
      card.appendChild(el('div','name',box.where));
      if(box.rent!==null)card.appendChild(el('div','desc','Rent gold · '+box.rent));
      box.rows.forEach(function(row){officeRow(card,row.count+' '+row.what,row.who+(row.forName?' · For '+row.forName:''),[]);});
      if(!box.rows.length)card.appendChild(el('div','desc','No visible drop-offs.'));
      card.appendChild(el('div','desc','Take it at the board.'));
      if(box.records.length){
        var details=el('details','card');details.appendChild(el('summary','','Records'));
        box.records.forEach(function(row){details.appendChild(el('div','desc',[row.who,row.act,row.count,row.what,row.note].filter(Boolean).join(' · ')));});card.appendChild(details);
      }
    });
    return card;
  }

  // ------------------------------------------------------------ drawing --
  function applyLook() {
    if (!root || !root.style.setProperty) return;
    var palettes = [
      ['#1b1712','#100e0b','#e4d8bd','#a99c80','#fbf0d4','#d9b25f','#c5a05c','#0c0a08'],
      ['#1a1e23','#0f1215','#d8e0ea','#93a1b2','#f2f6fb','#9cc3ea','#6a90b3','#0b0d10'],
      ['#ece0c4','#dccba6','#3b2d1a','#6e5b3f','#24190b','#8a5a12','#906839','#f6eedb'],
      ['#12100c','#0b0a08','#d9cfb4','#baa98b','#f6e9c8','#e9d19b','#c6aa6d','#0b0a08']
    ];
    var values = palettes[Math.max(0,Math.min(3,Number(look.theme)||0))];
    ['--menu-bg1','--menu-bg2','--menu-text','--menu-dim','--menu-bright','--menu-acc','--menu-edge','--menu-field'].forEach(function (key,i) {
      var value = values[i];
      if (i < 2 && Number(look.opacity) < 100) {
        value = 'rgba(' + [parseInt(value.slice(1,3),16),parseInt(value.slice(3,5),16),parseInt(value.slice(5,7),16),look.opacity/100].join(',') + ')';
      }
      root.style.setProperty(key,value);
    });
    root.style.setProperty('--menu-round',String(look.corners + 4) + 'px');
    root.style.setProperty('--menu-width',String(look.width) + 'px');
    root.style.setProperty('--menu-text-size',String(look.text) + 'px');
  }
  function embeddedApi(source) {
    var names = {skills:'thornswoodSkills',party:'thornswoodParty',journal:'thornswoodJournal',
                 help:'thornswoodHelp',settings:'thornswoodSettings',dungeons:'thornswoodDungeons'};
    return window[names[source]];
  }
  function detachEmbedded() {
    if (currentEmbedded) currentEmbedded.api.detachEsc();
    currentEmbedded = null;
    elBody.className = 'body';
  }
  function confirmChoice(title, warning, run) {
    cancelLeave();
    leaveChoice = el('div','menu-leave');
    var card = el('div','card'); card.appendChild(el('div','name',title)); card.appendChild(el('p','desc',warning));
    var row = el('div','row'), back = el('button','tsbtn','Back'), confirm = el('button','tsbtn primary','Confirm');
    back.onclick = cancelLeave;
    confirm.onclick = function () { cancelLeave(); run(); };
    row.appendChild(back); row.appendChild(confirm); card.appendChild(row); leaveChoice.appendChild(card);
    root.appendChild(leaveChoice); back.focus();
  }
  function reasonAction(title, run, detail) {
    cancelLeave();
    leaveChoice = el('div','menu-leave');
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
    row.appendChild(back); row.appendChild(confirm); card.appendChild(row); leaveChoice.appendChild(card);
    root.appendChild(leaveChoice); reason.focus();
  }
  function durationReason(title, ban, run) {
    cancelLeave();
    leaveChoice=el('div','menu-leave');
    var card=el('div','card');card.appendChild(el('div','name',title));
    var length=document.createElement('select');length.setAttribute('aria-label','Duration');
    var choices=ban?[['30m','30 minutes'],['2h','2 hours'],['1d','1 day'],['3d','3 days'],['1w','1 week'],['forever','Permanent']]:[['5m','5 minutes'],['15m','15 minutes'],['30m','30 minutes'],['2h','2 hours'],['1d','1 day']];
    choices.forEach(function(pair){var option=el('option','',pair[1]);option.value=pair[0];length.appendChild(option);});
    card.appendChild(length);
    var reason=document.createElement('textarea');reason.setAttribute('aria-label','Reason');reason.maxLength=300;card.appendChild(reason);
    var row=el('div','row'),back=el('button','tsbtn','Back'),confirm=el('button','tsbtn primary','Confirm');
    confirm.disabled=true;reason.oninput=function(){confirm.disabled=!String(reason.value||'').trim();};back.onclick=cancelLeave;
    confirm.onclick=function(){var text=String(reason.value||'').replace(/\s+/g,' ').trim().slice(0,300);if(!text)return;var duration=length.value;cancelLeave();run(duration,text);};
    row.appendChild(back);row.appendChild(confirm);card.appendChild(row);leaveChoice.appendChild(card);root.appendChild(leaveChoice);reason.focus();
  }
  function cancelLeave() {
    if (!leaveChoice) return;
    leaveChoice.remove(); leaveChoice = null;
  }
  function whenLeave(run) {
    if (currentEmbedded && currentEmbedded.api.beforeEscLeave) { currentEmbedded.api.beforeEscLeave(run); return; }
    if (!character || character.creating || !(typed[tab] && Object.keys(typed[tab]).length ||
        warDraft || enginePanel && enginePanel.inst.dirty && enginePanel.inst.dirty())) { run(); return; }
    cancelLeave();
    leaveChoice = el('div','menu-leave');
    var card = el('div','card');
    card.appendChild(el('div','name','Unsaved changes'));
    var row = el('div','row');
    var keep = el('button','tsbtn','Keep editing'), discard = el('button','tsbtn primary','Discard and continue');
    keep.onclick = cancelLeave;
    var leaving = tab;
    discard.onclick = function () {
      if (tab !== leaving) { cancelLeave(); return; }
      typed[leaving] = {}; if(leaving==='combat-rules')combatDraftRevision=null; warDraft = null; cancelLeave(); run();
    };
    row.appendChild(keep); row.appendChild(discard); card.appendChild(row); leaveChoice.appendChild(card);
    root.appendChild(leaveChoice); keep.focus();
  }
  function choose(key) {
    if (key === tab || !tabOf(key)) return;
    if(questClockTimer&&typeof clearInterval==='function')clearInterval(questClockTimer);questClockTimer=0;
    if(questRefreshTimer&&typeof clearInterval==='function')clearInterval(questRefreshTimer);questRefreshTimer=0;
    whenLeave(function () {
      if(jailClockTimer&&typeof clearInterval==='function')clearInterval(jailClockTimer);jailClockTimer=0;
      var oldTab=tabOf(tab);if(oldTab&&oldTab.source==='staff-world')net('/staffworld '+oldTab.sub+' close');
      boardPlacement=null;tab = key; status = ''; statusKind = ''; resetOfficeArm(); draw(true);keepLive();
      if(tab==='staff-record')requestRecord();
      if(tab==='staff-reports')requestReports();
      if(tab==='staff-trade-log'){requestTradeLog();draw(true);}
      var selected=tabOf(tab);if(selected&&selected.source==='quests')net('/myquests');
      if(tab==='events'||tab==='staff-events')eventSend(['view']);
      if(selected&&selected.source==='staff-world'){worldFilter='';worldGroup='';staffWorldData=null;draw(true);net('/staffworld '+selected.sub+' view');}
    });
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
  function questSettings(wrap,model) {
    if (!model) return;
    var card=el('div','card'); card.appendChild(el('div','name','Quest withdrawal'));
    var mins=document.createElement('input'),hours=document.createElement('input');
    var duration=Number(model.leaveSeconds)||0;
    [hours,mins].forEach(function(box){box.type='number';box.min='0';box.step='1';});
    hours.value=String(Math.floor(duration/3600));mins.value=String(Math.floor(duration/60)%60);mins.max='59';
    hours.setAttribute('aria-label','Quest wait hours');mins.setAttribute('aria-label','Quest wait minutes');
    var save=officeButton('Save',function(){
      var h=Number(hours.value),m=Number(mins.value);
      if(!Number.isSafeInteger(h)||h<0||!Number.isSafeInteger(m)||m<0||m>59||hours.value===''||mins.value===''){
        status='Use whole hours and minutes from 0 to 59.';statusKind='no';drawFoot();return '';
      }
      return '/questsettings leave '+(h*3600+m*60);
    });
    officeRow(card,'Wait after leaving work','',[hours,mins,save]);wrap.appendChild(card);
    var rewards=el('div','card'); rewards.appendChild(el('div','name','Guild quest rewards'));
    (Array.isArray(model.rows)?model.rows:[]).forEach(function(q){
      var id=String(q.id||'');if(!/^[a-z0-9_.-]+$/i.test(id))return;
      var gold=document.createElement('input'); gold.type='number';gold.min=String(q.min||0);
      if(Number.isFinite(q.max))gold.max=String(q.max);
      gold.step='1';gold.value=String(q.gold);
      gold.setAttribute('aria-label',String(q.name)+' gold');
      var mode=document.createElement('select');mode.setAttribute('aria-label',String(q.name)+' reward scope');
      [['new','New takers only'],['live','Everyone, live']].forEach(function(entry){
        var option=el('option','',entry[1]);option.value=entry[0];mode.appendChild(option);
      });
      mode.value=q.mode==='live'?'live':'new';
      var commit=officeButton('Save',function(){
        var n=Number(gold.value);
        if(gold.value===''||!Number.isSafeInteger(n)||n<Number(q.min||0)||(Number.isFinite(q.max)&&n>q.max)){
          status='Enter a whole reward within the allowed range.';statusKind='no';drawFoot();return '';
        }
        return '/questsettings pay '+id+' '+n+' '+mode.value;
      });
      officeRow(rewards,String(q.name||id),'',[gold,mode,commit]);
    });
    wrap.appendChild(rewards);
  }
  var claimFilter='All', claimHold='', claimSearch='';
  function claimRows(x){return Array.isArray(x)?x:[];}
  function claimsList(o,staff) {
    var card=el('div','card'); card.appendChild(el('div','name',staff?'Building claims':'Buildings in your hold'));
    var rows=claimRows(o.buildings), controls=el('div','row');
    ['All','Rent','Debt'].forEach(function(label){
      var chip=el('button','tsbtn '+(claimFilter===label?'primary':''),label);
      chip.onclick=function(){claimFilter=label;draw(true);}; controls.appendChild(chip);
    });
    var pick=document.createElement('select');pick.setAttribute('aria-label','Hold');
    var keys={};rows.forEach(function(r){if(r.hold)keys[r.hold]=r.where||r.hold;});
    [['','Any hold']].concat(Object.keys(keys).sort().map(function(k){return [k,keys[k]];})).forEach(function(r){
      var option=el('option','',r[1]);option.value=r[0];pick.appendChild(option);
    });
    pick.value=claimHold;pick.onchange=function(){claimHold=pick.value;draw(true);};
    controls.appendChild(pick);
    var search=document.createElement('input'); search.setAttribute('aria-label','Find building'); search.placeholder='Find building';search.value=claimSearch;
    search.onchange=function(){claimSearch=search.value;draw(true);}; controls.appendChild(search);
    card.appendChild(controls);
    rows.filter(function(r){
      return (!claimHold||r.hold===claimHold)&&(!claimSearch||(r.name+' '+(r.by||'')+' '+r.id).toLowerCase().indexOf(claimSearch.toLowerCase())>=0)&&
        (claimFilter==='All'||(claimFilter==='Rent'&&r.rent)||(claimFilter==='Debt'&&claimRows(r.owing).length));
    }).forEach(function(r){
      var wrap=el('div','row');var words=el('div','');
      words.appendChild(el('div','name',r.name));
      words.appendChild(el('div','desc',(r.where||'')+' · '+(r.by||'Unclaimed')+(r.rent?' · Rent '+r.rent.amount+' gold':'')+
        (claimRows(r.owing).length?' · Debt '+r.owing.reduce(function(n,x){return n+(Number(x.owed)||0);},0):'')+(r.current?' · Last opened':'')));
      wrap.appendChild(words);
      if(staff&&r.by){
        wrap.appendChild(officeButton('End claim','/evict '+r.id,'Press again to end the claim on '+r.name));
        var change=el('button','tsbtn','Set rent');
        var amount=document.createElement('input'); amount.type='number';amount.min='0';amount.step='1';amount.value=r.rent?String(r.rent.amount):'0';amount.setAttribute('aria-label','Rent for '+r.name);
        change.onclick=function(){var n=Number(amount.value);if(!Number.isSafeInteger(n)||n<0)return;
          reasonAction('Change rent for '+r.name,function(reason){officeSay('/rent building '+r.id+' '+(n||'-')+' '+reason);});};
        wrap.appendChild(amount);wrap.appendChild(change);
      }
      if(staff&&r.furniture){
        var cap=document.createElement('input');cap.type='number';cap.min='0';cap.step='1';cap.value=String(r.furniture.cap);cap.setAttribute('aria-label','Furniture cap for '+r.name);
        var save=el('button','tsbtn','Save cap');save.onclick=function(){var n=Number(cap.value);if(Number.isSafeInteger(n)&&n>=0)officeSay('/furniture cap '+n+' '+r.id);};
        wrap.appendChild(el('div','desc','Furniture '+r.furniture.here+'/'+r.furniture.cap));wrap.appendChild(cap);wrap.appendChild(save);
      }
      card.appendChild(wrap);
    });
    return card;
  }

  function stallsClaims(o) {
    var card=el('div','card');card.appendChild(el('div','name','Stall claims'));
    claimRows(o.stalls).forEach(function(r){
      officeRow(card,r.place,r.name+' · #'+r.profile+' · '+r.hold,[officeButton('End claim','/stall endby '+r.id,'Press again to end '+r.name+'’s stall keeping')]);
    });
    if(!claimRows(o.stalls).length)card.appendChild(el('div','desc','No stalls held.'));
    return card;
  }
  function staffOfficeTool(tool) {
    var o = officePage();
    if (!o || !o.staff) return;
    var wrap = el('div', 'cards');
    downClocks = [];
    if (tool === 'door') { wrap.appendChild(officeDoor(o.door)); if(o.buildings)wrap.appendChild(claimsList(o,true)); if(o.stalls)wrap.appendChild(stallsClaims(o)); }
    else if (tool === 'world') wrap.appendChild(officeWorld(o.world));
    else if (tool === 'ships') wrap.appendChild(officeShips());
    else if (tool === 'carts') {
      var transport=el('div','card');
      transport.appendChild(el('div','name','Carriages and ferries'));
      officeRow(transport,'','',[officeButton('Fares and drivers','/ride staff all')]);
      wrap.appendChild(transport);
      if(o.carts)wrap.appendChild(officeCarts());
    }
    else if (tool === 'company') wrap.appendChild(officeCompany(o.company));
    else if (tool === 'craft') officeCraft(wrap, o.craft);
    else if (tool === 'down') officeDown(wrap, o.down);
    else if (tool === 'quests') questSettings(wrap,o.quests);
    else if(tool==='staffBoards')wrap.appendChild(officeBoards(o.staffBoards,true));
    elBody.appendChild(wrap);
  }
  function drawSearch() {
    searchResults.textContent = '';
    var query = String(searchBox.value || '').toLowerCase().trim();
    if (!query) return;
    tabs().filter(function (item) {
      return (item.group + ' ' + item.section + ' ' + item.label).toLowerCase().indexOf(query) >= 0;
    }).forEach(function (item) {
      var result = el('button','',item.group + ' / ' + item.label);
      result.onclick = function () { choose(item.key); searchBox.value = ''; drawSearch(); };
      searchResults.appendChild(result);
    });
  }
  var questFilter='All';
  var questClockTimer=0;
  var questRefreshTimer=0;
  var questCompass=null;
  function setQuestBearing(label){
    if(!label){if(questCompass)questCompass.style.display='none';return;}
    if(!questCompass){
      questCompass=el('div','','');questCompass.id='ts-quest-compass';
      questCompass.style.cssText='position:fixed;left:50%;top:12%;transform:translateX(-50%);pointer-events:none;z-index:4;color:#e9d19b;text-shadow:1px 1px 3px #000;font-size:16px;font-family:serif';
      document.body.appendChild(questCompass);
    }
    questCompass.style.display='block';questCompass.textContent=String(label);
  }
  var destinationPanel=null;
  function closeDestinationMap(){
    if(!destinationPanel)return;
    destinationPanel.remove();destinationPanel=null;tell('map closed');
  }
  function showDestinationMap(row){
    closeDestinationMap();
    if(!row||!Array.isArray(row.pos))return;
    var target=row.map||{world:row.cell,name:row.cell,pos:row.pos,landmarks:[],interior:true};
    var layer=el('div','destination-map');destinationPanel=layer;
    layer.style.cssText='position:fixed;inset:0;z-index:18000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.60);font:16px Georgia,serif;color:#f2e4c5;';
    var panel=el('section');panel.style.cssText='width:min(720px,88vw);padding:24px;background:#211a13;border:1px solid #b49b66;box-shadow:0 12px 48px #000;';
    panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Destination map');
    var heading=el('h2','',row.title||'Destination');heading.style.cssText='font-size:24px;margin:0 0 6px;';panel.appendChild(heading);
    var location=el('div','',String(target.name||target.world));location.style.cssText='color:#c6aa6d;margin-bottom:8px;';panel.appendChild(location);
    panel.appendChild(el('div','',target.entrance?'Exterior entrance · '+target.entrance:target.interior?'Interior location':'Location map · recorded landmarks'));
    var grid=el('div');grid.style.cssText='position:relative;height:min(380px,46vh);margin:16px 0;overflow:hidden;border:1px solid #8d7955;background:repeating-linear-gradient(0deg,transparent 0 39px,#87765344 40px),repeating-linear-gradient(90deg,#16140e 0 39px,#87765344 40px);';
    panel.appendChild(grid);
    var marks=(target.landmarks||[]).filter(function(m){return m&&Array.isArray(m.pos)&&m.pos.length===2&&m.pos.every(Number.isFinite);});
    var radius=marks.reduce(function(max,m){return Math.max(max,Math.abs(m.pos[0]-target.pos[0]),Math.abs(m.pos[1]-target.pos[1]));},2800)*1.18;
    var scale=1;
    function addPoint(name,x,y,chosen){
      if(x<5||x>95||y<5||y>95)return;
      var d=el('div','',chosen?'◆ '+name:'• '+name);d.style.cssText='position:absolute;left:'+x+'%;top:'+y+'%;transform:translate(-50%,-50%);white-space:nowrap;font-size:14px;color:'+(chosen?'#f4cf83':'#c1b9a3')+';text-shadow:0 1px 4px #000;';grid.appendChild(d);
    }
    function drawMap(){
      grid.textContent='';
      var north=el('div','','↑ N');north.style.cssText='position:absolute;top:8px;right:10px;color:#c6aa6d;';grid.appendChild(north);
      var width=grid.clientWidth||640,height=grid.clientHeight||380,ratio=height/width;
      function project(pos){return [50+(pos[0]-target.pos[0])*42*ratio*scale/radius,50-(pos[1]-target.pos[1])*42*scale/radius];}
      marks.forEach(function(m){var pt=project(m.pos);addPoint(m.name,pt[0],pt[1],false);});
      var pt=project(target.pos);addPoint(target.entrance||row.title||'Destination',pt[0],pt[1],true);
    }
    function action(label,run){var button=el('button','',label);button.style.cssText='margin:4px 8px 0 0;padding:8px 14px;background:#33291b;color:#f3e4c1;border:1px solid #b49b66;font:16px Georgia,serif;cursor:pointer;';button.onclick=run;panel.appendChild(button);return button;}
    action('−',function(){scale=Math.max(.5,scale/1.5);drawMap();});
    action('+',function(){scale=Math.min(8,scale*1.5);drawMap();});
    action('Center',function(){scale=1;drawMap();});
    action('Clear marker',function(){tell('quest-marker clear');closeDestinationMap();});
    var closeButton=action('Close',closeDestinationMap);
    layer.appendChild(panel);document.body.appendChild(layer);drawMap();
    if(closeButton.focus)closeButton.focus();
    tell('map opened');
  }
  function questsView(){
    var data=character.activeQuests||{}, wrap=el('div','cards'), chips=el('div','row');
    ['All','Board','Guild'].forEach(function(kind){var b=el('button','tsbtn '+(kind===questFilter?'primary':''),kind);b.onclick=function(){questFilter=kind;draw(true);};chips.appendChild(b);});
    var clear=el('button','tsbtn','Clear marker');clear.onclick=function(){tell('quest-marker clear');};chips.appendChild(clear);
    wrap.appendChild(chips);
    var board=(data.board||[]).map(function(r){return {source:'Board',title:r.title||(r.letter?'Letter':r.haul?'Haul':'Job'),id:r.n,location:r.where,check:r.text,gold:r.reward,active:r.active!==false,waitUntil:r.waitUntil,hold:r.hold,position:r.position,cell:r.cell,map:r.map};});
    var rows=board.concat(data.guild||[]).filter(function(r){return questFilter==='All'||r.source===questFilter;});
    var clocks=[];
    rows.forEach(function(r){
      var card=el('div','card');card.appendChild(el('div','name',r.title));
      card.appendChild(el('div','desc',r.source+(r.kind?' · '+r.kind:'')+(r.location?' · '+r.location:'')+(r.gold?' · '+r.gold+' gold':'')+(r.progress?' · '+r.progress:'')));
      if(r.check)card.appendChild(el('p','desc',r.check));
      if(r.waitUntil){var clock=el('div','desc','');clocks.push({element:clock,until:r.waitUntil});card.appendChild(clock);}
      if(r.source==='Guild'&&r.active&&r.canLeave){
        var leave=officeButton('Hand it back',function(){return '/myquests leave '+r.id+(r.token?' '+r.token:'');},'Press again to hand back '+r.title);
        card.appendChild(leave);
      }
      if(r.source==='Board'&&r.active){
        card.appendChild(officeButton('Hand it back',function(){return '/myquests board-leave '+r.hold+' '+r.id;},'Press again to hand back '+r.title));
        card.appendChild(el('div','desc','Return to its notice board first.'));
      }
      ['Map','Compass'].forEach(function(label){
        var button=el('button','tsbtn',label);
        button.disabled=!Array.isArray(r.position)||!r.cell;
        if(button.disabled)button.title='This work has no verified marker location.';
        else button.onclick=function(){whenLeave(function(){close('');tell('quest-marker '+JSON.stringify({title:r.title,cell:r.cell,pos:r.position,map:r.map,compass:label==='Compass',openMap:label==='Map'}));});};
        card.appendChild(button);
      });
      wrap.appendChild(card);
    });
    if(!rows.length)wrap.appendChild(el('div','desc','No quests in this view.'));
    function tick(){clocks.forEach(function(c){var left=Math.max(0,Math.ceil((c.until-Date.now())/1000));c.element.textContent=left?'Take again in '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'Available again';});}
    tick();if(questClockTimer&&typeof clearInterval==='function')clearInterval(questClockTimer);if(clocks.length&&typeof setInterval==='function')questClockTimer=setInterval(tick,1000);
    if(!questRefreshTimer&&typeof setInterval==='function')questRefreshTimer=setInterval(function(){if(!officeArmed)net('/myquests');},10000);
    elBody.appendChild(wrap);
  }

  function healthView() {
    var health = el('div','card'); health.appendChild(el('div','name','Wounds and illness'));
    if (!character.health.length) health.appendChild(el('p','desc','No current wounds or illness.'));
    else {
      character.health.forEach(function (line) { health.appendChild(el('div','desc',String(line))); });
      var treat = el('button','tsbtn','Tend to wounds');
      treat.onclick = function () { close(''); net('/treat me'); };
      health.appendChild(treat);
    }
    elBody.appendChild(health);
  }
  function staffContractsView() {
    var book = character.contracts;
    (book.signed || []).concat(book.all||[]).forEach(function(c){
      var card=el('div','card');
      card.appendChild(el('div','name','#'+c.n+' '+c.from+' and '+c.to));
      card.appendChild(el('div','desc',String(c.terms)));
      if(c.mark||c.otherMark) card.appendChild(el('div','desc',[c.mark,c.otherMark].filter(Boolean).join(' · ')));
      elBody.appendChild(card);
    });
    if (!(book.signed||[]).length && !(book.all||[]).length) elBody.appendChild(el('p','lead','No signed contracts.'));
  }
  var selectedReport='', reportSearch='', reportState='open';
  function requestReports(){net('/menustaff reports view');}
  function reportsView(){
    var data=view&&view.reports,rows=data&&Array.isArray(data.rows)?data.rows:[];
    var bar=el('div','row'), list=el('div','card'), detail=el('div','card');
    [['open','Open'],['taken','Taken'],['closed','Closed']].forEach(function(item){var n=rows.filter(function(r){return reportMatches(r,item[0]);}).length,b=el('button','tsbtn'+(reportState===item[0]?' primary':''),item[1]+' ('+n+')');b.onclick=function(){reportState=item[0];selectedReport='';draw(true);};bar.appendChild(b);});
    var search=el('input','');search.placeholder='Find';search.setAttribute('aria-label','Find report');search.value=reportSearch;search.oninput=function(){reportSearch=search.value;drawList();};bar.appendChild(search);
    var refresh=el('button','tsbtn','Refresh');refresh.onclick=requestReports;bar.appendChild(refresh);elBody.appendChild(bar);
    var cols=el('div','');cols.style.cssText='display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:10px';cols.appendChild(list);cols.appendChild(detail);elBody.appendChild(cols);
    function reportMatches(row,state){var v=row.state||'new';return state==='open'?v==='new':state==='taken'?v==='taken':v!=='new'&&v!=='taken';}
    function details(r){
      detail.textContent='';if(!r){detail.appendChild(el('div','dim','Choose a report.'));return;}
      detail.appendChild(el('div','name',(r.kind==='help'?'Call for help':'Report')+' from '+r.name));
      detail.appendChild(el('div','desc',r.title));if(r.target)officeRow(detail,'About',r.target+' #'+r.targetProfile,[]);
      officeRow(detail,'Where',String(r.cell||'')+' '+(r.pos||[]).join(', '),[]);if(r.targetPlace)officeRow(detail,'Other character',String(r.targetPlace.cell||'')+' '+(r.targetPlace.pos||[]).join(', '),[]);
      if(r.claimedBy)officeRow(detail,'Taken by',r.claimedBy,[]);
      var load=el('button','tsbtn','Read case details');load.onclick=function(){net('/menustaff reports detail '+r.id+' '+r.revision);};detail.appendChild(load);
      (r.replies||[]).forEach(function(reply){officeRow(detail,reply.by,reply.text,[]);});
      if(r.nearbyChat&&r.nearbyChat.length){var evidence=el('details','');evidence.appendChild(el('summary','','Nearby text evidence'));r.nearbyChat.forEach(function(line){evidence.appendChild(el('p','dim',new Date(line.at).toLocaleTimeString()+' · '+line.name+' #'+line.profile+' · '+line.text));});detail.appendChild(evidence);}
      if(r.state==='closed'||r.state==='not doing this')return;
      var commands=el('div','row'),act=function(word,text){net('/menustaff reports '+word+' '+r.id+' '+r.revision+(text?' '+text:''));};
      if(!r.claimedBy){var claim=el('button','tsbtn','Take it');claim.onclick=function(){act('claim');};commands.appendChild(claim);}
      if(r.owned||!r.claimedBy){var reply=el('button','tsbtn','Reply');reply.onclick=function(){reasonAction('Reply to '+r.name,function(text){act('reply',text);},'The reply is saved in the staff case and sent to the reporting character when online.');};commands.appendChild(reply);var close=el('button','tsbtn','Close');close.onclick=function(){confirmChoice('Close this report','Mark this case closed?',function(){act('close');});};commands.appendChild(close);}
      if(Number.isSafeInteger(r.profile)&&r.profile>0){var go=el('button','tsbtn','Go to them');go.onclick=function(){net('/goto #'+r.profile);};commands.appendChild(go);}
      detail.appendChild(commands);
    }
    function drawList(){list.textContent='';var result=rows.filter(function(r){return reportMatches(r,reportState)&&[r.name,r.title,r.target,r.profile,r.targetProfile].join(' ').toLowerCase().indexOf(reportSearch.toLowerCase())>=0;});
      if(!result.length)list.appendChild(el('p','dim',data?(data.error||'No reports in this view.'):'Loading reports…'));
      if(!result.some(function(r){return r.id===selectedReport;}))selectedReport=result.length?result[0].id:'';
      result.forEach(function(r){var b=el('button','tsbtn'+(r.id===selectedReport?' primary':''),new Date(r.at).toLocaleTimeString()+' · '+r.name+' · '+r.title);b.style.cssText='display:block;width:100%;white-space:normal;text-align:left;margin-bottom:6px';b.onclick=function(){selectedReport=r.id;drawList();net('/menustaff reports detail '+r.id+' '+r.revision);};list.appendChild(b);});details(result.find(function(r){return r.id===selectedReport;}));
    }
    drawList();
  }
  function requestRecord() { net('/menustaff record '+recordFilters.days); }
  function staffRecordView() {
    var d=view&&view.record, rows=d&&Array.isArray(d.rows)?d.rows:[];
    var bar=el('div','row'), table=el('table','table'), body=el('tbody','');
    function filterSelect(label,key,items,changed) {
      var box=el('select','');box.setAttribute('aria-label',label);
      items.forEach(function(item){var o=el('option','',item[1]);o.value=item[0];box.appendChild(o);});
      if(!items.some(function(item){return String(item[0])===String(recordFilters[key]);}))recordFilters[key]='';
      box.value=String(recordFilters[key]);box.onchange=function(){recordFilters[key]=box.value;changed();};bar.appendChild(box);
    }
    function values(key){return Array.from(new Set(rows.map(function(r){return r[key];}).filter(Boolean))).sort();}
    function drawRows(){
      body.textContent='';var search=recordFilters.person.toLowerCase();
      rows.forEach(function(r){
        if(recordFilters.action&&r.did!==recordFilters.action || recordFilters.staff&&r.by!==recordFilters.staff)return;
        if(search&&[r.by,r.who,r.byProfile?'#'+r.byProfile:'',r.whoProfile?'#'+r.whoProfile:''].join(' ').toLowerCase().indexOf(search)<0)return;
        var row=el('tr',''), date=new Date(r.at);[date.toLocaleString(),r.by+(r.byProfile?' #'+r.byProfile:''),cap(r.did)+(r.minutes?' '+r.minutes+' min':''),r.who+(r.whoProfile?' #'+r.whoProfile:''),r.why].forEach(function(value){row.appendChild(el('td','',value));});body.appendChild(row);
      });
      if(!body.children.length){var empty=el('tr',''),cell=el('td','dim',d?(d.error||'No matching actions.'):'Loading the staff record…');cell.colSpan=5;empty.appendChild(cell);body.appendChild(empty);}
    }
    filterSelect('Every action','action',[['','Every action']].concat(values('did').map(function(v){return [v,cap(v)];})),drawRows);
    filterSelect('Every staff member','staff',[['','Every staff member']].concat(values('by').map(function(v){return [v,v];})),drawRows);
    filterSelect('Record period','days',[[7,'Last 7 days'],[30,'Last 30 days'],[365,'Last year']],requestRecord);
    var search=el('input','');search.type='search';search.setAttribute('aria-label','Find a person');search.placeholder='Find a person';search.value=recordFilters.person;search.oninput=function(){recordFilters.person=search.value;drawRows();};bar.appendChild(search);
    var refresh=el('button','tsbtn','Refresh');refresh.onclick=requestRecord;bar.appendChild(refresh);elBody.appendChild(bar);
    var heading=el('tr','');['When','Staff','Did','To','Why'].forEach(function(v){heading.appendChild(el('th','',v));});table.appendChild(heading);table.appendChild(body);elBody.appendChild(table);drawRows();
    if(d&&d.limited)elBody.appendChild(el('p','dim','The most recent 250 actions from the last 256 KB of the retained log. Older actions may be omitted.'));
    if(d&&d.skipped)elBody.appendChild(el('p','dim',d.skipped+' unreadable record lines were skipped.'));
    var detail=el('div','card'),profile=el('input','');profile.type='number';profile.min='1';profile.step='1';profile.placeholder='Character number';profile.setAttribute('aria-label','Online character record number');
    detail.appendChild(el('div','name','Character record'));detail.appendChild(profile);
    var read=el('button','tsbtn','Read');read.onclick=function(){var n=Number(profile.value);if(Number.isSafeInteger(n)&&n>0)net('/menustaff characterrecord #'+n);};detail.appendChild(read);elBody.appendChild(detail);
    var current=view&&view.personalRecord;
    if(current){if(current.error)detail.appendChild(el('div','dim',current.error));else{detail.appendChild(el('div','name',current.name+' #'+current.profile));personalRecordView(current.data);}}

  }
  function serverHealthView() {
    var d=view&&view.health;if(!d)return;
    var card=el('div','card');card.appendChild(el('div','name',(d.server||'Current server').toUpperCase()));
    var fmtValue=function(n,unit){return Number.isFinite(n)?n+unit:'Unavailable';};
    var up=Number.isFinite(d.uptime)?Math.floor(d.uptime/3600)+'h '+Math.floor(d.uptime%3600/60)+'m':'Unavailable';
    var s=d.sample||{},loop=s.loop||{};
    [['Uptime',up],['People online',String(d.online)],['Memory (process)',fmtValue(d.rssMB,' MB')],['CPU (one core)',fmtValue(s.cpu,'%')],['Event loop busy',s.busy||'Unavailable'],['Gamemode CPU',fmtValue(s.gameMode,'%')],['Loop delay p50',fmtValue(loop.p50,' ms')],['Loop delay p99',fmtValue(loop.p99,' ms')],['Loop delay worst',fmtValue(loop.worst,' ms')],['Sample time',s.at?new Date(s.at).toLocaleTimeString():'No sample yet']].forEach(function(r){officeRow(card,r[0],r[1],[]);});
    card.appendChild(officeButton('Refresh','/menustaff view'));
    elBody.appendChild(card);
    var people=el('div','card');people.appendChild(el('div','name','Transport'));(d.connections||[]).forEach(function(r){officeRow(people,r.name+' #'+r.profile,r.ping+' ms · '+r.loss+'% packet loss',[]);});
    if(!d.connections||!d.connections.length)people.appendChild(el('div','dim','No connection measurements.'));
    elBody.appendChild(people);
  }
  function personalRecordView(model){
    var d=model||character.records||{},tile=el('div','record-tiles');tile.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;';
    var holdNames={falkreath:'Falkreath',solitude:'Haafingar',morthal:'Hjaalmarch',windhelm:'Eastmarch',whiterun:'Whiterun',winterhold:'Winterhold',dawnstar:'The Pale',markarth:'The Reach',riften:'The Rift',ravenrock:'Solstheim',elsewhere:'Elsewhere'};
    [['Caught from the water',d.fish],['Ore mined',d.ore],['Crops harvested',d.crops],['Carcasses dressed',d.carcasses],['Potions and poisons made',d.potions],['Things sold directly',d.sold],['Things sold from stalls',d.stallSold],['Deaths',d.deaths]].forEach(function(row){
      if(!Number.isFinite(row[1]))return;var card=el('div','card');card.appendChild(el('div','dim',row[0]));card.appendChild(el('div','name',String(row[1])));
      if(row[0]==='Deaths'&&d.lastDeath)card.appendChild(el('div','desc','Last in '+(holdNames[d.lastDeath]||d.lastDeath)));
      if(row[0]==='Things sold directly'&&Number.isSafeInteger(d.saleGold))card.appendChild(el('div','desc',String(d.saleGold)+' gold received'));
      if(row[0]==='Things sold from stalls'&&Number.isSafeInteger(d.stallGold))card.appendChild(el('div','desc',String(d.stallGold)+' gold earned'));tile.appendChild(card);
    });
    elBody.appendChild(tile);elBody.appendChild(el('p','dim','Recorded since tracking began.'));
    var holds=el('div','card'),values=d.holds||{};holds.appendChild(el('div','name','Time in each hold'));
    var most=Math.max(1,...Object.values(values));
    Object.keys(values).sort(function(a,b){return values[b]-values[a];}).forEach(function(k){var ms=values[k];if(!Number.isFinite(ms)||ms<=0)return;var hours=ms/3600000;
      officeRow(holds,holdNames[k]||k,hours>=24?(hours/24).toFixed(1)+' days':hours>=1?hours.toFixed(1)+' hours':Math.floor(ms/60000)+' minutes',[]);var track=el('div','track');track.style.cssText='height:4px;background:var(--menu-edge,#906839);margin:0 0 8px';var fill=el('div','');fill.style.cssText='width:'+Math.round(100*ms/most)+'%;background:var(--menu-acc,#d9b25f);height:100%';track.appendChild(fill);holds.appendChild(track);
    });
    if(!Object.keys(values).length)holds.appendChild(el('div','dim','No hold time recorded yet.'));
    elBody.appendChild(holds);
  }
  var purseOpen={};
  var liveTimer=0;
  function purseView(){
    var data=character.purse,card=el('div','card');card.appendChild(el('div','name','Purse'));
    card.appendChild(el('div','desc',data.gold===null?'Gold unavailable':data.gold+' gold carried'));
    card.appendChild(el('div','name','Past trades'));
    (data.trades||[]).forEach(function(row){
      var details=el('details','card');details.open=!!purseOpen[row.id];details.ontoggle=function(){purseOpen[row.id]=details.open;};
      details.appendChild(el('summary','',String(row.them)+' · '+new Date(row.at).toLocaleString()));
      function pile(name,items,gold){details.appendChild(el('div','name',name));if(gold)details.appendChild(el('div','desc',gold+' gold'));(items||[]).forEach(function(item){details.appendChild(el('div','desc',item.c+' '+item.n));});if(!gold&&(!items||!items.length))details.appendChild(el('div','desc','Nothing'));}
      pile('You gave',row.gave,row.goldGave);pile('You received',row.got,row.goldGot);card.appendChild(details);
    });
    if(!data.trades||!data.trades.length)card.appendChild(el('div','desc','No recorded trades yet.'));
    elBody.appendChild(card);
  }
  function keepLive(){
    if(liveTimer&&typeof clearInterval==='function')clearInterval(liveTimer);liveTimer=0;
    if(tab==='purse'||tab==='skill-body'){
      net('/pick refresh');if(typeof setInterval==='function')liveTimer=setInterval(function(){net('/pick refresh');},5000);
    }
  }
  function showAnnouncement(v){
    if(!v||typeof v.id!=='string'||v.id===announcementShown||typeof v.text!=='string'||v.text.length>300)return;
    announcementShown=v.id;if(announcementLayer)announcementLayer.remove();if(announcementHide)clearTimeout(announcementHide);
    var layer=el('div','');layer.setAttribute('role','status');layer.setAttribute('aria-label','Announcement from staff');
    layer.style.cssText=v.banner?'position:fixed;top:12%;left:50%;transform:translateX(-50%);max-width:70%;padding:18px 30px;text-align:center;font:18px Georgia,serif;color:#f8edcf;background:#211a12;border:1px solid #b8955a;z-index:2147482500;pointer-events:none':'position:fixed;left:24px;bottom:155px;max-width:45%;padding:10px 14px;font:16px Georgia,serif;color:#f8edcf;background:#211a12;border:1px solid #b8955a;z-index:2147482500;pointer-events:none';
    layer.appendChild(el('div','','Announcement from staff'));layer.appendChild(el('div','',v.text));document.body.appendChild(layer);announcementLayer=layer;
    announcementHide=setTimeout(function(){if(announcementLayer===layer){layer.remove();announcementLayer=null;}},10000);
  }
  function staffWorldView(kind){
    var d=staffWorldData&&staffWorldData.tab===kind?staffWorldData:null,wrap=el('div','cards');
    var tools=el('div','row'),refresh=el('button','tsbtn','Refresh');refresh.onclick=function(){net('/staffworld '+kind+' view');};tools.appendChild(refresh);wrap.appendChild(tools);
    if(!d){wrap.appendChild(el('p','desc','Loading the server view.'));elBody.appendChild(wrap);return;}
    if(d.said)wrap.appendChild(el('p','desc',d.said));
    if(!d.allowed){wrap.appendChild(el('p','desc','World access is unavailable.'));elBody.appendChild(wrap);return;}
    var card=el('div','card');card.appendChild(el('div','name',d.server==='dev'?'Dev server':'Main server'));wrap.appendChild(card);
    function field(label,value,parent){var row=el('div','row');row.appendChild(el('span','desc',label));row.appendChild(el('span','',value));(parent||card).appendChild(row);}
    function search(label,render){var input=el('input');input.setAttribute('aria-label',label);input.setAttribute('placeholder',label);input.value=worldFilter;input.oninput=function(){worldFilter=input.value;render();};tools.appendChild(input);}
    if(kind==='announcements'){
      var message=el('textarea');message.setAttribute('aria-label','Announcement text');message.maxLength=300;message.value=announcementText;message.oninput=function(){announcementText=message.value;};card.appendChild(message);
      var send=el('button','tsbtn primary','Send now');send.onclick=function(){var value=announcementText.trim();if(!value)return;confirmChoice('Send to '+d.server,'Send this announcement to everyone currently online on this server?',function(){net('/staffworld announcements send '+value.replace(/[\r\n]/g,' '));});};card.appendChild(send);
      card.appendChild(el('div','desc','Current game realm only.'));
      if(d.scheduled&&d.scheduled.editable){
        var schedule=el('input');schedule.type='datetime-local';schedule.setAttribute('aria-label','Send at local date and time');schedule.value=announcementWhen;schedule.oninput=function(){announcementWhen=schedule.value;};card.appendChild(schedule);
        var banner=el('label','row');var check=el('input');check.type='checkbox';check.checked=announcementBanner;check.onchange=function(){announcementBanner=check.checked;};banner.appendChild(check);banner.appendChild(el('span','desc','In-game banner'));card.appendChild(banner);
        var later=el('button','tsbtn','Schedule');later.onclick=function(){var message=announcementText.trim(),when=new Date(announcementWhen).getTime();if(!message||!Number.isSafeInteger(when)||when<Date.now())return;confirmChoice('Schedule announcement','Send to the current realm at '+new Date(when).toLocaleString()+'?',function(){net('/staffworld announcements schedule '+d.scheduled.revision+' '+when+' '+(announcementBanner?'banner':'notice')+' '+message.replace(/[\r\n]/g,' '));});};card.appendChild(later);
        var showNow=el('button','tsbtn','Send in-game now');showNow.onclick=function(){var message=announcementText.trim();if(!message)return;confirmChoice('Send to '+d.server,'Show this announcement in the current realm now?',function(){net('/staffworld announcements schedule '+d.scheduled.revision+' now '+(announcementBanner?'banner':'notice')+' '+message.replace(/[\r\n]/g,' '));});};card.appendChild(showNow);
        var queue=el('div','card');queue.appendChild(el('div','name','Scheduled announcements'));wrap.appendChild(queue);
        (d.scheduled.rows||[]).forEach(function(r){var line=el('div','card');line.appendChild(el('div','name',r.text));line.appendChild(el('div','desc',new Date(r.when).toLocaleString()+' · '+r.name+' · '+cap(r.status)));if(r.status==='sent'||r.status==='partial')line.appendChild(el('div','desc',r.dispatched+' of '+r.targeted+' published'));if(r.canCancel){var cancel=el('button','tsbtn','Cancel');cancel.onclick=function(){confirmChoice('Cancel announcement','Remove the queued announcement?',function(){net('/staffworld announcements cancel '+d.scheduled.revision+' '+r.id);});};line.appendChild(cancel);}queue.appendChild(line);});
      }

      if(d.discord){
        var destination=d.discord.target||d.server;
        var discordCard=el('div','card');discordCard.appendChild(el('div','name',destination==='dev'?'Discord · staff updates':'Discord · announcements'));wrap.appendChild(discordCard);
        if(!d.discord.available)discordCard.appendChild(el('div','desc',d.discord.error||'Discord scheduling is unavailable.'));
        else{
          if((d.discord.targets||[]).length>1){
            var chooseRealm=el('select');chooseRealm.setAttribute('aria-label','Discord destination');
            d.discord.targets.forEach(function(target){var option=el('option','',target==='main'?'Main announcements':'Dev staff updates');option.value=target;option.selected=target===destination;chooseRealm.appendChild(option);});
            chooseRealm.disabled=!!discordIntent;chooseRealm.onchange=function(){net('/staffworld announcements discord-view '+chooseRealm.value);};discordCard.appendChild(chooseRealm);
          }
          var discordMessage=el('textarea');discordMessage.setAttribute('aria-label','Discord announcement text');discordMessage.maxLength=300;discordMessage.value=discordText;discordMessage.oninput=function(){discordText=discordMessage.value;};discordCard.appendChild(discordMessage);
          var discordDate=el('input');discordDate.type='datetime-local';discordDate.setAttribute('aria-label','Discord announcement local date and time');discordDate.value=discordWhen;discordDate.oninput=function(){discordWhen=discordDate.value;};discordCard.appendChild(discordDate);
          function sendDiscord(when){
            var message=discordText.trim().replace(/[\r\n]/g,' ');if(!message||!Number.isSafeInteger(when))return;
            if((!discordIntent||discordIntent.when!==when||discordIntent.text!==message||discordIntent.target!==destination)&&when!==0&&when<Date.now()+10000)return;
            if(discordIntent&&(discordIntent.when!==when||discordIntent.text!==message||discordIntent.target!==destination)){status='Refresh or retry the pending Discord announcement before changing it.';statusKind='no';drawFoot();return;}
            if(!discordIntent){var bytes=new Uint32Array(4);if(window.crypto&&window.crypto.getRandomValues)window.crypto.getRandomValues(bytes);else return;discordIntent={id:'d'+Array.from(bytes,n=>n.toString(16).padStart(8,'0')).join(''),when:when,text:message,target:destination};}
            var intent=discordIntent;
            confirmChoice(when?'Schedule Discord announcement':'Send Discord announcement','Send to '+(intent.target==='dev'?'Dev staff updates':'Main announcements')+(when?' at '+new Date(when).toLocaleString():' now')+'?',function(){net('/staffworld announcements discord-send '+intent.target+' '+intent.id+' '+intent.when+' '+intent.text);});
          }
          var sendDiscordNow=el('button','tsbtn','Send Discord now');sendDiscordNow.onclick=function(){sendDiscord(0);};discordCard.appendChild(sendDiscordNow);
          var discordLater=el('button','tsbtn','Schedule Discord');discordLater.onclick=function(){sendDiscord(new Date(discordWhen).getTime());};discordCard.appendChild(discordLater);
          if(discordIntent){discordCard.appendChild(el('div','desc','Request '+discordIntent.id+' can be refreshed or retried.'));var retry=el('button','tsbtn','Retry pending request');retry.onclick=function(){if(discordIntent.target!==destination){net('/staffworld announcements discord-view '+discordIntent.target);return;}discordText=discordIntent.text;discordMessage.value=discordText;sendDiscord(discordIntent.when);};discordCard.appendChild(retry);}
          (d.discord.rows||[]).forEach(function(r){var line=el('div','card');line.appendChild(el('div','name',r.text));line.appendChild(el('div','desc',new Date(r.when).toLocaleString()+' · '+r.name+' · '+cap(r.state)));if(r.why)line.appendChild(el('div','desc',r.why));if(r.canCancel){var button=el('button','tsbtn','Cancel Discord');button.onclick=function(){confirmChoice('Cancel Discord announcement','Remove this scheduled Discord announcement for '+(destination==='dev'?'Dev staff updates':'Main announcements')+'?',function(){net('/staffworld announcements discord-cancel '+destination+' '+r.id);});};line.appendChild(button);}discordCard.appendChild(line);});
        }
      }
      if(d.relay){
        var relayCard=el('div','card');relayCard.appendChild(el('div','name','Game announcement destinations'));wrap.appendChild(relayCard);
        if(!d.relay.available)relayCard.appendChild(el('p','desc','The game announcement relay is unavailable.'));
        else{
          var target=d.relay.target,choose=el('select');choose.setAttribute('aria-label','Game announcement destination');
          (d.relay.targets||[]).forEach(function(value){var option=el('option','',value==='main'?'Main game':'Dev game');option.value=value;option.selected=target===value;choose.appendChild(option);});
          choose.disabled=!!relayIntent;choose.onchange=function(){net('/staffworld announcements relay-view '+choose.value);};relayCard.appendChild(choose);
          var text=el('textarea');text.setAttribute('aria-label','Relay announcement text');text.maxLength=300;text.value=relayIntent?relayIntent.text:'';relayCard.appendChild(text);
          var date=el('input');date.type='datetime-local';date.setAttribute('aria-label','Relay announcement local date and time');relayCard.appendChild(date);
          var bannerChoice=el('label','row'),bannerCheck=el('input');bannerCheck.type='checkbox';bannerCheck.checked=relayIntent?relayIntent.banner:true;bannerChoice.appendChild(bannerCheck);bannerChoice.appendChild(el('span','desc','In-game banner'));relayCard.appendChild(bannerChoice);
          function sendRelay(when){
            var message=text.value.trim().replace(/[\r\n]/g,' '),intent=relayIntent;
            if(intent){if(intent.target!==target){net('/staffworld announcements relay-view '+intent.target);return;}}
            else{if(!message||!Number.isSafeInteger(when)||when&&when<Date.now()+10000)return;var bytes=new Uint32Array(4);if(!window.crypto||!window.crypto.getRandomValues)return;window.crypto.getRandomValues(bytes);intent={id:Array.from(bytes,n=>n.toString(16).padStart(8,'0')).join(''),text:message,target:target,when:when,banner:bannerCheck.checked};}
            confirmChoice('Game announcement','Send to '+(intent.target==='main'?'Main game':'Dev game')+(intent.when?' at '+new Date(intent.when).toLocaleString():' now')+'?',function(){relayIntent=intent;net('/staffworld announcements relay-send '+intent.target+' '+intent.id+' '+intent.when+' '+(intent.banner?'banner':'notice')+' '+intent.text);});
          }
          var nowButton=el('button','tsbtn','Send to selected game');nowButton.onclick=function(){sendRelay(0);};relayCard.appendChild(nowButton);
          var laterButton=el('button','tsbtn','Schedule for selected game');laterButton.onclick=function(){sendRelay(new Date(date.value).getTime());};relayCard.appendChild(laterButton);
          if(relayIntent)relayCard.appendChild(el('p','desc','Retried requests keep the same event and destination.'));
          (d.relay.rows||[]).forEach(function(row){var item=el('div','card');item.appendChild(el('div','name',row.text));item.appendChild(el('div','desc',new Date(row.when).toLocaleString()+' / '+cap(row.state)+' / '+row.dispatched+' of '+row.targeted+' published'));if(row.canCancel){var cancel=el('button','tsbtn','Cancel game announcement');cancel.onclick=function(){confirmChoice('Cancel game announcement','Cancel the selected event?',function(){net('/staffworld announcements relay-cancel '+target+' '+row.id);});};item.appendChild(cancel);}relayCard.appendChild(item);});
        }
      }
      var history=el('div','card');history.appendChild(el('div','name','Sent'));(d.history||[]).forEach(function(row){history.appendChild(el('div','desc',new Date(row.at).toLocaleString()+' · '+row.by));history.appendChild(el('p','',row.text));});if(!(d.history||[]).length)history.appendChild(el('p','desc','No recent announcements.'));wrap.appendChild(history);
    }else if(kind==='time'){
      var t=d.time||{};field('Server clock',new Date(t.real).toLocaleString());field('Season',cap(t.season));field('Season changes',t.next?new Date(t.next).toLocaleString():'Unavailable');field('Outdoor temperature shift',Number.isFinite(t.shift)?t.shift+'°':'Unavailable');
      if(t.clock){
        var c=t.clock,gameDate=new Date(c.gameMs),clockCard=el('div','card');wrap.appendChild(clockCard);clockCard.appendChild(el('div','name','Game clock'));
        field('Current date and time',gameDate.toLocaleString(undefined,{timeZone:'UTC'}),clockCard);field('Game minutes per real minute',String(c.rate),clockCard);
        if(d.admin&&c.editable){
          var rate=el('input');rate.type='number';rate.min='1';rate.max='60';rate.step='1';rate.value=c.rate;rate.setAttribute('aria-label','Game minutes per real minute');clockCard.appendChild(rate);
          var saveRate=el('button','tsbtn','Save rate');saveRate.onclick=function(){var n=Number(rate.value);if(!Number.isInteger(n)||n<1||n>60)return;confirmChoice('Set game clock rate','Advance the realm calendar at '+n+' times real time?',function(){net('/staffworld time clock '+c.revision+' rate '+n);});};clockCard.appendChild(saveRate);
          var hour=el('input');hour.type='time';hour.value=gameDate.toISOString().slice(11,16);hour.setAttribute('aria-label','Set game hour');clockCard.appendChild(hour);
          var saveHour=el('button','tsbtn','Set time');saveHour.onclick=function(){if(!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(hour.value))return;confirmChoice('Set game time','Change the realm clock to '+hour.value+'?',function(){net('/staffworld time clock '+c.revision+' hour '+hour.value);});};clockCard.appendChild(saveHour);
          var reset=el('button','tsbtn','Reset to real calendar');reset.onclick=function(){confirmChoice('Reset game clock','Restore the default UTC hour and one-to-one calendar?',function(){net('/staffworld time clock '+c.revision+' reset');});};clockCard.appendChild(reset);
        }
      }
      if(d.admin&&t.epoch){var select=el('select');select.setAttribute('aria-label','Set season');['spring','summer','autumn','winter'].forEach(function(season){var option=el('option','',cap(season));option.value=season;option.selected=t.season===season;select.appendChild(option);});card.appendChild(select);var save=el('button','tsbtn','Set season');save.onclick=function(){confirmChoice('Change the season','The seasonal calendar will start the selected season now.',function(){net('/staffworld time season '+t.epoch+' '+select.value);});};card.appendChild(save);}
      if(t.weatherRules){
        var overrides=el('div','card');overrides.appendChild(el('div','name','Hold weather'));wrap.appendChild(overrides);
        (t.weatherRules.rows||[]).forEach(function(r){
          var line=el('div','card');overrides.appendChild(line);line.appendChild(el('div','name',r.name));field('Current sky',r.kind?cap(r.kind)+' · '+(r.forced?'Override':'Seasonal'):'Next seasonal roll',line);if(r.until)field('Until',new Date(r.until).toLocaleString(),line);
          if(!d.admin)return;
          var choose=el('select');choose.setAttribute('aria-label','Weather for '+r.name);[['clear','Clear'],['cloudy','Cloudy'],['rain','Rain'],['snow','Snow']].forEach(function(pair){var option=el('option','',pair[1]);option.value=pair[0];choose.appendChild(option);});choose.value=r.kind||'clear';line.appendChild(choose);
          var duration=el('input');duration.type='number';duration.min='1';duration.max='1440';duration.step='1';duration.value='30';duration.setAttribute('aria-label','Weather minutes for '+r.name);line.appendChild(duration);
          var save=el('button','tsbtn','Set weather');save.onclick=function(){var minutes=Number(duration.value);if(!Number.isInteger(minutes)||minutes<1||minutes>1440)return;confirmChoice('Set weather in '+r.name,'Apply this sky for '+minutes+' minutes?',function(){net('/staffworld time weather '+t.weatherRules.revision+' '+r.climate+' '+choose.value+' '+minutes);});};line.appendChild(save);
          if(r.forced){var reset=el('button','tsbtn','Resume seasonal weather');reset.onclick=function(){confirmChoice('Resume weather in '+r.name,'End the current weather override?',function(){net('/staffworld time weather '+t.weatherRules.revision+' '+r.climate+' normal 0');});};line.appendChild(reset);}
        });
      }
      var weather=el('div','card');weather.appendChild(el('div','name','Current shared weather'));(t.weather||[]).forEach(function(row){field(row.climate,cap(row.kind)+' · until '+new Date(row.until).toLocaleTimeString(),weather);});if(!(t.weather||[]).length)weather.appendChild(el('div','desc','No current shared weather rolls.'));wrap.appendChild(weather);
    }else if(kind==='economy'){
      var rows=el('div','card');wrap.appendChild(rows);var chips=el('div','row');card.appendChild(chips);
      function renderEconomy(){rows.textContent='';var q=worldFilter.toLowerCase();if(worldGroup==='merchants'){
        rows.appendChild(el('div','name','Merchant ledgers'));(d.merchants||[]).filter(row=>!q||String(row.name+' '+row.reference+' '+row.hold).toLowerCase().includes(q)).forEach(function(row){
          var entry=el('div','card');rows.appendChild(entry);entry.appendChild(el('div','name',row.name+' · '+(row.hold||row.cell)));field(row.reference,row.purse===null?'Ledger not initialized':row.purse+' gold',entry);
          var details=d.merchant&&d.merchant.reference===row.reference?d.merchant:null;
          var inspect=el('button','tsbtn',details?'Refresh ledger':'Inspect stock');inspect.onclick=function(){net('/staffworld economy merchant '+JSON.stringify([row.reference,details?details.offset:0]));};entry.appendChild(inspect);
          if(details){field('Revision',details.revision===null?'Unavailable':String(details.revision),entry);field('Settlement',details.pending?'Pending':'No pending transfer',entry);field('Stock entries',String(details.total),entry);
            if(details.canContribute){
              var contribution=el('div','card');contribution.appendChild(el('div','name','Contribute from your pack'));
              var amount=el('input');amount.type='number';amount.min='1';amount.max='100000';amount.step=1;amount.value='1';amount.setAttribute('aria-label','Contribution count');contribution.appendChild(amount);
              var itemName=el('input');itemName.maxLength=120;itemName.placeholder='Exact item name';itemName.setAttribute('aria-label','Contribution item');contribution.appendChild(itemName);
              function donate(kind){var n=Number(amount.value),item=kind==='fund'?'':itemName.value.trim();if(!Number.isInteger(n)||n<1||n>100000||kind==='restock'&&!item)return;confirmChoice('Contribute '+n+' '+(kind==='fund'?'gold':item),'Transfer from your own carried inventory to this trader. Stand within trade range.',function(){net('/staffworld economy contribute '+JSON.stringify([row.reference,details.revision,kind,n,item]));});}
              var fund=el('button','tsbtn','Contribute gold');fund.onclick=function(){donate('fund');};contribution.appendChild(fund);
              var restock=el('button','tsbtn','Contribute stock');restock.onclick=function(){donate('restock');};contribution.appendChild(restock);entry.appendChild(contribution);
            }
            (details.stock||[]).forEach(function(item){field(item.name+(item.desc?' · '+item.desc:'')+(item.ageUnknown?' · Age unavailable':''),String(item.count),entry);});
            if(details.offset>0){var prev=el('button','tsbtn','Previous');prev.onclick=function(){net('/staffworld economy merchant '+JSON.stringify([row.reference,Math.max(0,details.offset-100)]));};entry.appendChild(prev);}
            if(details.offset+100<details.total){var next=el('button','tsbtn','More');next.onclick=function(){net('/staffworld economy merchant '+JSON.stringify([row.reference,details.offset+100]));};entry.appendChild(next);}
          }
        });
      }else{rows.appendChild(el('div','name','Recorded activity, last seven days'));(d.economy||[]).filter(row=>!q||row.hold.toLowerCase().includes(q)||row.activity.some(a=>a.items.some(item=>item.name.toLowerCase().includes(q)))).forEach(function(row){rows.appendChild(el('h3','',cap(row.hold)));row.activity.forEach(function(a){rows.appendChild(el('div','desc',cap(a.kind)));a.items.filter(item=>!q||row.hold.toLowerCase().includes(q)||item.name.toLowerCase().includes(q)).forEach(item=>field(item.name,String(item.count),rows));});});}}
      ['activity','merchants'].forEach(function(key){var b=el('button','tsbtn',cap(key));b.onclick=function(){worldGroup=key;renderEconomy();};chips.appendChild(b);});search('Find a hold, merchant or item',renderEconomy);renderEconomy();

    }else if(kind==='events'){
      // World events (#9721): an admin switches each on and off.
      var ev=d.events,evCard=el('div','card');wrap.appendChild(evCard);
      if(!ev||ev.error){evCard.appendChild(el('p','desc',ev&&ev.error||'World events are unavailable.'));}
      else{
        evCard.appendChild(el('p','desc','Every event starts off. While one is on, its enemies stand and what it holds cannot be claimed. Switching it off takes its enemies out of the world and opens what it held. A held city\'s own people die when it is taken and do not come back when it is freed.'));
        if(d.admin&&ev.rows.length){var allOn=el('button','tsbtn primary','Switch every event on');allOn.onclick=function(){confirmChoice('Switch every event on','Stand every event\'s enemies up and lock every held city?',function(){net('/staffworld events all '+ev.revision+' on');});};evCard.appendChild(allOn);
          var allOff=el('button','tsbtn','Switch every event off');allOff.onclick=function(){confirmChoice('Switch every event off','Take every event\'s enemies out of the world and open every held city?',function(){net('/staffworld events all '+ev.revision+' off');});};evCard.appendChild(allOff);}
        ev.rows.forEach(function(r){var item=el('div','card');item.appendChild(el('div','name',r.name));item.appendChild(el('div','desc',r.about));
          field('State',r.on?'On since '+new Date(r.since).toLocaleString():'Off',item);
          field('Enemies',r.on?r.standing+' standing, '+r.fallen+' fallen, of '+r.slots:r.slots+' in '+r.groups+' groups',item);
          field('Locks',r.buildings+' buildings'+(r.holds.length?', the cities of '+r.holds.map(cap).join(', '):''),item);
          if(r.holds.length)field('Its people',r.people===null?'Unknown on this server':r.peopleGone?r.people+' gone':r.people+' in the city',item);
          if(d.admin){var flip=el('button','tsbtn'+(r.on?'':' primary'),r.on?'Switch off':'Switch on');flip.onclick=function(){confirmChoice((r.on?'Switch off ':'Switch on ')+r.name,r.on?'Take every one of its enemies out of the world and let its buildings be claimed?':'Stand its enemies up and lock what it holds from being claimed?',function(){net('/staffworld events switch '+ev.revision+' '+r.id+' '+(r.on?'off':'on'));});};item.appendChild(flip);
            if(!r.on&&r.peopleGone){var back=el('button','tsbtn','Bring its people back');back.onclick=function(){confirmChoice('Bring back the people of '+r.name,'Put the city\'s own traders, drivers and animals back in the world?',function(){net('/staffworld events people '+ev.revision+' '+r.id);});};item.appendChild(back);}}
          evCard.appendChild(item);});
      }
    }else if(kind==='patrols'){
      var data=d.patrols,patrolCard=el('div','card');wrap.appendChild(patrolCard);
      if(!data||data.error){patrolCard.appendChild(el('p','desc',data&&data.error||'Patrol settings unavailable.'));}else{
        field('Current war stage',data.stage||'Default',patrolCard);field('Roads permitted now',data.activeCap===null?'Unavailable':String(data.activeCap),patrolCard);field('Settings',data.revision===data.activeRevision?'In force':'Saved for next gamemode reload',patrolCard);
        var canEdit=data.editable&&d.admin;
        function send(change,title){confirmChoice(title||'Save patrol settings','Apply these settings on the next gamemode reload?',function(){net('/staffworld patrols save '+data.revision+' '+JSON.stringify(change));});}
        function number(parent,label,value,min,max){var row=el('label','row');row.appendChild(el('span','desc',label));var input=el('input');input.type='number';input.min=min;input.max=max;input.step='1';input.value=value;input.disabled=!canEdit;input.setAttribute('aria-label',label);row.appendChild(input);parent.appendChild(row);return input;}
        function toggle(parent,label,val){var row=el('label','row');var input=el('input');input.type='checkbox';input.checked=val;input.disabled=!canEdit;input.setAttribute('aria-label',label);row.appendChild(input);row.appendChild(el('span','desc',label));parent.appendChild(row);return input;}
        var on=toggle(patrolCard,'Patrols out',data.on),most=number(patrolCard,'Roads at once, at most',data.most,0,10),back=number(patrolCard,'Back after dying',data.returnMinutes,1,1440),leash=number(patrolCard,'Strays from its point',data.leash,256,8192),tier=number(patrolCard,'Fights at tier',data.tier===null?'':data.tier,0,5),stageCaps={};
        patrolCard.appendChild(el('div','name','By war stage'));
        (data.stages||[]).forEach(function(s){stageCaps[s.id]=number(patrolCard,s.name+' road cap',Object.prototype.hasOwnProperty.call(data.stageMost,s.id)?data.stageMost[s.id]:'',0,10);});
        if(canEdit){var save=el('button','tsbtn primary','Save patrol limits');save.onclick=function(){var caps={};Object.keys(stageCaps).forEach(k=>{if(stageCaps[k].value!=='')caps[k]=Number(stageCaps[k].value);});send(['global',{on:on.checked,most:Number(most.value),returnMinutes:Number(back.value),leash:Number(leash.value),tier:tier.value===''?null:Number(tier.value),stageMost:caps}]);};patrolCard.appendChild(save);}
        (data.roads||[]).forEach(function(r){var entry=el('div','card');wrap.appendChild(entry);entry.appendChild(el('div','name',r.name+' · '+r.id));field('Points',String(r.points),entry);field('Members alive',r.members===null?'Unavailable':String(r.members),entry);field('Out now',r.active?'Permitted':'No',entry);var enabled=toggle(entry,'Enable '+r.name,r.on),back=number(entry,r.name+' return time',r.returnMinutes,1,1440),reach=number(entry,r.name+' leash',r.leash,256,8192);if(canEdit){var save=el('button','tsbtn','Save road');save.onclick=function(){send(['road',r.id,{on:enabled.checked,returnMinutes:Number(back.value),leash:Number(reach.value)}],r.name);};entry.appendChild(save);if(r.points<4){var add=el('button','tsbtn','Add point where I stand');add.onclick=function(){send(['point',r.id],r.name+' point');};entry.appendChild(add);}}});
        if(canEdit){var create=el('div','card');wrap.appendChild(create);create.appendChild(el('div','name','Add a road'));
          if(!data.draft){var roadId=el('input');roadId.placeholder='Road id';roadId.setAttribute('aria-label','New road ID');create.appendChild(roadId);var roadName=el('input');roadName.placeholder='Road name';roadName.setAttribute('aria-label','New road name');create.appendChild(roadName);var begin=el('button','tsbtn','Start road where I stand');begin.onclick=function(){net('/staffworld patrols save '+data.revision+' '+JSON.stringify(['draft',roadId.value.trim(),roadName.value.trim()]));};create.appendChild(begin);}
          else{field(data.draft.name,String(data.draft.points)+' draft points',create);if(data.draft.points<4){var add=el('button','tsbtn','Add point where I stand');add.onclick=function(){net('/staffworld patrols save '+data.revision+' '+JSON.stringify(['draftpoint']));};create.appendChild(add);}if(data.draft.points>=2){var save=el('button','tsbtn','Save draft road');save.onclick=function(){send(['draftsave'],'Save new road');};create.appendChild(save);}var cancel=el('button','tsbtn','Cancel draft');cancel.onclick=function(){net('/staffworld patrols save '+data.revision+' '+JSON.stringify(['draftcancel']));};create.appendChild(cancel);}
        }
      }
    }else if(kind==='npcs'){
      var npc=d.npcs,rows=el('div','card');wrap.appendChild(rows);
      var drafts=typed['staff-npcs']||(typed['staff-npcs']={});
      var chips=el('div','row');card.appendChild(chips);
      function renderNpcs(){
        rows.textContent='';var q=worldFilter.toLowerCase();
        if(!npc){rows.appendChild(el('p','desc','World NPC rules unavailable.'));return;}
        if(worldGroup==='protected'){
          rows.appendChild(el('div','name','Protected service NPCs'));
          (npc.protected||[]).filter(function(r){return !q||String(r.role+' '+r.reference+' '+r.base+' '+r.cell).toLowerCase().includes(q);}).forEach(function(r){field(r.role+' · '+r.reference+' · '+r.cell,'Invincible',rows);});return;
        }
        if(!npc.editable)rows.appendChild(el('p','desc','Rules are read-only.'));
        (npc.kinds||[]).filter(function(r){return (!worldGroup||worldGroup==='all'||r.role===worldGroup)&&(!q||String(r.species+' '+r.role).toLowerCase().includes(q));}).forEach(function(r){
          var item=el('div','card');rows.appendChild(item);item.appendChild(el('div','name',cap(r.species)+' · '+cap(r.role)));field('Authored placements',String(r.placed),item);field('Additional admitted',String(r.extra),item);
          var inputs={},canEdit=d.admin&&npc.editable,values=r.value||{},draft=drafts[r.kind]||{};
          function edit(key,input){var change=drafts[r.kind]||(drafts[r.kind]={});if(input.value===(values[key]===null?'':String(values[key])))delete change[key];else change[key]=input.value;if(!Object.keys(change).length)delete drafts[r.kind];}
          function numberInput(key,label,min,max,step,defaultLabel){
            var line=el('label','row');line.appendChild(el('span','desc',label));var input=el('input');input.type='number';input.min=min;input.max=max;input.step=step;input.value=Object.prototype.hasOwnProperty.call(draft,key)?draft[key]:values[key]===null?'':values[key];input.oninput=function(){edit(key,input);};input.placeholder=defaultLabel;input.disabled=!canEdit;input.setAttribute('aria-label',label+' for '+r.species);line.appendChild(input);item.appendChild(line);inputs[key]=input;
          }
          numberInput('tier','Tier',0,5,1,'Authored: '+r.tiers.join(', '));
          numberInput('healthMultiplier','Health multiplier',0.1,100,0.1,'1');
          numberInput('damageMultiplier','Damage multiplier',0.1,100,0.1,'1');
          var line=el('label','row');line.appendChild(el('span','desc','Aggression'));var select=el('select');select.disabled=!canEdit;select.setAttribute('aria-label','Aggression for '+r.species);[['','Authored'],['0','Unaggressive'],['1','Aggressive'],['2','Very aggressive'],['3','Frenzied']].forEach(function(v){var option=el('option','',v[1]);option.value=v[0];select.appendChild(option);});select.value=Object.prototype.hasOwnProperty.call(draft,'aggression')?draft.aggression:values.aggression===null?'':String(values.aggression);select.onchange=function(){edit('aggression',select);};line.appendChild(select);item.appendChild(line);inputs.aggression=select;
          numberInput('returnMinutes','Respawn (minutes)',1,1440,1,'Authored: '+r.returns.join(', '));
          numberInput('extraCap','Additional creature cap',0,1000,1,'Authored habitat caps');
          if(canEdit){var actions=el('div','row');var save=el('button','tsbtn primary','Save'),undo=el('button','tsbtn','Undo'),reset=el('button','tsbtn','Reset');save.onclick=function(){var next={};Object.keys(inputs).forEach(function(key){next[key]=inputs[key].value===''?null:Number(inputs[key].value);});if(Object.values(next).some(v=>v!==null&&!Number.isFinite(v)))return;confirmChoice('Save '+r.species+' rules','Apply these rules to the natural outdoor cast?',function(){net('/staffworld npcs save '+npc.revision+' '+r.kind+' '+JSON.stringify(next));});};undo.onclick=function(){delete drafts[r.kind];renderNpcs();};reset.onclick=function(){confirmChoice('Reset '+r.species+' rules','Restore authored values and habitat caps?',function(){net('/staffworld npcs reset '+npc.revision+' '+r.kind);});};actions.appendChild(save);actions.appendChild(undo);actions.appendChild(reset);item.appendChild(actions);}
        });
      }
      [['all','All'],['enemy','Enemies'],['animal','Animals'],['protected','Protected']].forEach(function(group){var b=el('button','tsbtn',group[1]);b.onclick=function(){worldGroup=group[0];renderNpcs();};chips.appendChild(b);});search('Find NPC type or service',renderNpcs);renderNpcs();
    }else if(kind==='spawns'){
      var v=d.spawns,rows=el('div','card');wrap.appendChild(rows);if(v){field('Controlled NPCs',String(v.runtime.controlled));field('Loaded',String(v.runtime.loaded));field('Commanded spawns',String(v.commanded));}
      var chips=el('div','row');card.appendChild(chips);
      var habitatQuery=el('input');habitatQuery.value=v&&v.query||'';habitatQuery.maxLength=120;habitatQuery.setAttribute('aria-label','Find a habitat');habitatQuery.placeholder='Hold, habitat or species';tools.appendChild(habitatQuery);
      function querySpawns(group,offset){net('/staffworld spawns query '+JSON.stringify([group,habitatQuery.value,offset]));}
      var find=el('button','tsbtn','Find');find.onclick=function(){querySpawns(v&&v.group||'all',0);};tools.appendChild(find);habitatQuery.onkeydown=function(e){if(e.key==='Enter'){e.preventDefault();find.click();}};
      var pages=el('div','row');rows.parentNode.appendChild(pages);
      if(v&&typeof v.total==='number'){
        var prev=el('button','tsbtn','Previous'),more=el('button','tsbtn','More');prev.disabled=v.offset<=0;more.disabled=v.offset+v.rows.length>=v.total;
        prev.onclick=function(){querySpawns(v.group,Math.max(0,v.offset-v.size));};more.onclick=function(){querySpawns(v.group,v.offset+v.size);};
        pages.appendChild(prev);pages.appendChild(el('span','desc',v.total?String(v.offset+1)+'–'+String(v.offset+v.rows.length)+' of '+v.total:'0 habitats'));pages.appendChild(more);
      }
      function renderSpawns(){
        rows.textContent='';
        if(!v){rows.appendChild(el('p','desc','Population service unavailable.'));return;}
        (v.rows||[]).forEach(function(r){
          var item=el('div','card'),setting=r.setting;rows.appendChild(item);
          field(r.key+' · '+(r.hold?cap(r.hold)+' · ':'')+r.habitat+' · '+r.kind+((r.species||[]).length?' · '+r.species.join(', '):''),(setting?(setting.value.cap===null?'Authored cap '+setting.caps.join(', '):'Cap '+setting.value.cap):r.cap===null?'No shared cap':'Cap '+r.cap)+' · '+(r.loadedAlive===null?'Loaded alive unavailable':r.loadedAlive+' loaded alive')+' · '+r.placed+' placed · '+(setting&&setting.value.returnMinutes!==null?setting.value.returnMinutes:r.returnMinutes)+' min'+(r.protected?' · '+r.protected+' protected':''),item);
          if(r.dungeon){
            var dungeon=r.dungeon;
            item.textContent='';field(dungeon.name+' / '+cap(dungeon.status),'Tier '+dungeon.tier+' / '+dungeon.alive+' of '+dungeon.cap+' alive / '+dungeon.defeated+' of '+dungeon.required+' hunt targets defeated',item);
            if(dungeon.cooldownEndsAt)item.appendChild(el('div','desc','Returns '+new Date(dungeon.cooldownEndsAt).toLocaleString()));
            if(d.canGo&&dungeon.canGo){var go=el('button','tsbtn','Go to it');go.onclick=function(){confirmChoice('Go to '+dungeon.name,'Move to the recorded dungeon point?',function(){net('/staffworld spawns goto '+JSON.stringify(r.key));});};item.appendChild(go);}
            if(!d.admin)return;
            function request(action,values){net('/staffworld spawns dungeon '+JSON.stringify([dungeon.id,dungeon.revision,dungeon.runId,dungeon.runRevision,action,values||null]));}
            if(dungeon.canEdit){
              function num(label,value,min,max){var line=el('label','row'),input=el('input');input.type='number';input.min=min;input.max=max;input.step=1;input.value=String(value);input.setAttribute('aria-label',label+' for '+dungeon.name);line.appendChild(el('span','desc',label));line.appendChild(input);item.appendChild(line);return input;}
              var limit=num('Cap',dungeon.cap,1,24),min=num('Return minimum seconds',dungeon.backMin,0,86400),max=num('Return maximum seconds',dungeon.backMax,0,86400);
              var save=el('button','tsbtn','Save dungeon limits');save.onclick=function(){var values=[Number(limit.value),Number(min.value),Number(max.value)];if(!values.every(Number.isInteger)||values[0]<1||values[0]>24||values[1]<0||values[2]>86400||values[2]<values[1])return;confirmChoice('Save dungeon limits','Apply these limits to the next run?',function(){request('save',values);});};item.appendChild(save);
            }
            if(dungeon.fill){var fill=el('button','tsbtn','Fill it now');fill.disabled=dungeon.filling;fill.onclick=function(){confirmChoice('Fill '+dungeon.name,'Queue the existing encounter within its cap. Everybody must be outside.',function(){request('fill');});};item.appendChild(fill);}
            if(dungeon.clear){var clear=el('button','tsbtn','Clear it');clear.onclick=function(){confirmChoice('Clear '+dungeon.name,'Suspend its live enemies while empty, preserving hunt targets and reward state?',function(){request('clear');});};item.appendChild(clear);}
            return;
          }
          if(!setting)return;
          field('Admitted',String(setting.admitted)+' including authored placements',item);
          if(d.canGo&&setting.canGo){var go=el('button','tsbtn','Go there');go.onclick=function(){confirmChoice('Go to '+r.key,'Move to the recorded outdoor location? Hostile creatures may be present.',function(){net('/staffworld spawns goto '+JSON.stringify(r.key));});};item.appendChild(go);}
          if(!d.admin||!v.editable)return;
          function input(label,settingValue,min,max,hint){var line=el('label','row'),box=el('input');line.appendChild(el('span','desc',label));box.type='number';box.min=min;box.max=max;box.step=1;box.value=settingValue===null?'':String(settingValue);box.placeholder=hint;box.setAttribute('aria-label',label+' for '+r.key);line.appendChild(box);item.appendChild(line);return box;}
          var capBox=input('Total cap',setting.value.cap,setting.placed,1000,'Authored: '+setting.caps.join(', ')),backBox=input('Return minutes',setting.value.returnMinutes,1,1440,'NPC rules or authored: '+setting.returns.join(', '));
          var actions=el('div','row'),save=el('button','tsbtn primary','Save'),reset=el('button','tsbtn','Reset');
          save.onclick=function(){var next={cap:capBox.value===''?null:Number(capBox.value),returnMinutes:backBox.value===''?null:Number(backBox.value)};
            if(next.cap!==null&&(!Number.isInteger(next.cap)||next.cap<setting.placed||next.cap>1000)||next.returnMinutes!==null&&(!Number.isInteger(next.returnMinutes)||next.returnMinutes<1||next.returnMinutes>1440))return;
            confirmChoice('Save habitat settings','New admissions and returns will use these settings. Existing authored actors stay in place.',function(){net('/staffworld spawns save '+v.revision+' '+JSON.stringify([r.key,next]));});};
          reset.onclick=function(){confirmChoice('Reset habitat settings','Restore the authored cap and NPC return rules?',function(){net('/staffworld spawns reset '+v.revision+' '+JSON.stringify([r.key]));});};actions.appendChild(save);actions.appendChild(reset);item.appendChild(actions);
        });
      }
      ['all','dungeons','wildlife','towns'].forEach(function(key){var b=el('button','tsbtn',cap(key));b.setAttribute('aria-pressed',v&&v.group===key?'true':'false');b.onclick=function(){querySpawns(key,0);};chips.appendChild(b);});renderSpawns();
    }
    elBody.appendChild(wrap);
  }
  function eventSend(row){return net('/event-v1 '+JSON.stringify(row));}
  function eventsView(staff){
    var data=events||{},rows=Array.isArray(data.rows)?data.rows:[];
    var toolbar=el('div','row');
    var refresh=el('button','tsbtn','Refresh');refresh.onclick=function(){eventSend(['view']);};toolbar.appendChild(refresh);elBody.appendChild(toolbar);
    if(data.error)elBody.appendChild(el('p','desc',data.error));
    if(data.canHost&&!staff){
      var form=el('div','card');form.appendChild(el('div','name',data.staff?'Publish an event':'Submit an event for staff approval'));
      [['title','Event name','text',70],['place','Meeting place','text',100],['when','Date and time (local)','datetime-local',0],['details','Details','text',340]].forEach(function(field){
        var label=el('label','desc',field[1]),box=el(field[0]==='details'?'textarea':'input','');if(box.tagName==='INPUT')box.type=field[2];box.value=eventDraft[field[0]];box.setAttribute('aria-label',field[1]);if(field[3])box.maxLength=field[3];box.oninput=function(){eventDraft[field[0]]=box.value;};label.appendChild(box);form.appendChild(label);
      });
      var send=el('button','tsbtn',data.staff?'Publish':'Submit');send.onclick=function(){var when=new Date(eventDraft.when).getTime();if(!Number.isFinite(when)){status='Choose a date and time.';statusKind='no';drawFoot();return;}eventSend(['create',eventDraft.title.trim(),eventDraft.place.trim(),eventDraft.details.trim(),when]);};form.appendChild(send);elBody.appendChild(form);
    }
    rows.forEach(function(e){
      if(!staff&&e.state!=='open'&&!e.mine&&!e.joined)return;
      var card=el('div','card');card.appendChild(el('div','name',e.title));card.appendChild(el('div','desc',String(e.host)+' · '+new Date(e.when).toLocaleString()+' · '+e.place));
      card.appendChild(el('div','desc',e.details));card.appendChild(el('div','desc',cap(e.state)+' · '+e.count+' signed up'));
      if(e.myReward)card.appendChild(el('div','desc',e.myReward));
      function action(label,verb){var b=el('button','tsbtn',label);b.onclick=function(){eventSend([verb,e.id,e.revision]);};card.appendChild(b);}
      if(!staff&&e.state==='open'&&!e.joined&&e.when>Date.now())action('Sign up','signup');
      if(!staff&&e.state==='open'&&e.joined&&!e.myReward)action('Withdraw','withdraw');
      if((staff||e.mine)&&['pending','open'].indexOf(e.state)>=0)action('Cancel','cancel');
      if(staff&&e.state==='pending')action('Approve','approve');
      if(staff&&e.state==='open')action('Close signups','close');
      if(staff&&Array.isArray(e.members)){
        e.members.forEach(function(member){
          var line=el('div','row');line.appendChild(el('span','desc',member.name+' #'+member.pid+(member.reward?' · '+member.reward.name+' × '+member.reward.count+' ('+member.reward.state+')':'')));
          if(e.when<=Date.now()&&['open','closed'].includes(e.state)&&(!member.reward||member.reward.state==='pending')){
            var select=el('button','tsbtn',member.reward?'Finish reward':'Reward');select.onclick=function(){eventSelected=e.id;eventPerson=String(member.pid);eventItem='';eventSend(['items',e.id,e.revision,eventQuery]);draw(true);};line.appendChild(select);
            if(eventSelected===e.id&&eventPerson===String(member.pid)){
              if(!member.reward){
                var query=el('input','');query.value=eventQuery;query.placeholder='Item name or form ID';query.setAttribute('aria-label','Find event reward');query.oninput=function(){eventQuery=query.value;};line.appendChild(query);
                var find=el('button','tsbtn','Find');find.onclick=function(){eventSend(['items',e.id,e.revision,eventQuery]);};line.appendChild(find);
                var item=el('select','');item.setAttribute('aria-label','Event reward item');var blank=el('option','','Choose item');blank.value='';item.appendChild(blank);(data.items||[]).forEach(function(row){var option=el('option','',row.name+' ('+row.desc+')');option.value=row.desc;item.appendChild(option);});item.value=eventItem;item.onchange=function(){eventItem=item.value;};line.appendChild(item);
                var count=el('input','');count.type='number';count.min='1';count.max='1000';count.value=eventCount;count.setAttribute('aria-label','Event reward count');count.oninput=function(){eventCount=count.value;};line.appendChild(count);
              }
              var give=el('button','tsbtn',member.reward?'Finish reward':'Give reward');give.onclick=function(){if(!member.reward&&(!eventItem||!Number.isInteger(Number(eventCount))||Number(eventCount)<1||Number(eventCount)>1000))return;eventSend(['reward',e.id,e.revision,member.pid,eventItem,Number(eventCount)]);};line.appendChild(give);
            }
          }
          card.appendChild(line);
        });
      }
      elBody.appendChild(card);
    });
    if(!rows.length)elBody.appendChild(el('p','lead',events?'No events listed.':'Loading events.'));
  }
  function syncPortrait() {
    var wanted = shown && tab === 'identity' && character && !character.creating && character.identity ? Number(character.identity.profile) : 0;
    if (!(Number.isSafeInteger(wanted) && wanted > 0)) wanted = 0;
    if (wanted === portraitWanted) return;
    if (portraitWanted) tell('portrait close');
    portraitWanted = wanted; portraitLive = false; portraitAngle = Math.PI; portraitDrag = null;
    if (wanted) tell('portrait open ' + wanted);
  }
  function rotatePortrait(delta) {
    if (!portraitLive || !Number.isFinite(delta)) return;
    portraitAngle = ((portraitAngle + delta + Math.PI) % (2*Math.PI) + 2*Math.PI) % (2*Math.PI) - Math.PI;
    tell('portrait turn ' + portraitWanted + ' ' + portraitAngle.toFixed(5));
  }
  function identityView() {
    var id = character.identity || {}, layout = el('div','identity-layout');
    var picture=el('div','identity-picture');picture.tabIndex=portraitLive?0:-1;
    picture.setAttribute('aria-label','Character portrait. Drag or use the left and right arrow keys to turn.');
    picture.onpointerdown=function(ev){
      if(!portraitLive||ev.button!==0)return;
      portraitDrag={x:ev.clientX,id:ev.pointerId};
      if(picture.setPointerCapture)picture.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    };
    picture.onpointermove=function(ev){
      if(!portraitDrag||portraitDrag.id!==ev.pointerId)return;
      var dx=ev.clientX-portraitDrag.x;portraitDrag.x=ev.clientX;rotatePortrait(dx*0.012);
    };
    picture.onpointerup=picture.onpointercancel=picture.onlostpointercapture=function(){
      if(!portraitDrag)return;portraitDrag=null;if(shown&&tab==='identity')draw(false);
    };
    picture.onkeydown=function(ev){if(ev.key==='ArrowLeft'||ev.key==='ArrowRight'){rotatePortrait(ev.key==='ArrowLeft'?-0.18:0.18);ev.preventDefault();}};
    layout.appendChild(picture);
    var facts=el('div','identity-facts');facts.appendChild(el('div','name',id.name||'Character'));
    var details=[];if(id.profile)details.push('#'+id.profile);if(id.race)details.push(id.race);
    if(Number.isFinite(id.created)&&id.created>0)details.push(Math.max(0,Math.floor((Date.now()-id.created)/86400000))+' days since creation');
    if(Number.isFinite(id.trackedMs))details.push((id.trackedMs/3600000).toFixed(1)+' h played since tracking began');
    if(details.length)facts.appendChild(el('div','desc',details.join(' · ')));
    var tiles=el('div','identity-tiles');
    function tile(label,value){
      if(value===undefined||value===null||value==='')return;
      var card=el('div','card');card.appendChild(el('div','desc',label));card.appendChild(el('div','name',String(value)));tiles.appendChild(card);return card;
    }
    (id.memberships||[]).forEach(function(row){tile(row.kind==='faction'?'Faction':'Business',row.name+' · '+row.rank);});
    if(Array.isArray(id.offices)&&id.offices.length)tile('Offices',id.offices.join(', '));
    if(id.discord){tile('Discord roles',(id.discord.roles||[]).join(', ')||'None');tile('Patron tier',id.discord.patron||'None');}
    tile('Gold carried',id.gold);tile('Class',character['class']);tile('Profession',character.profession);
    tile('Speciality',character.half);tile('Skill points',character.points);
    if(id.hair&&id.hair.current&&/^#[0-9a-f]{6}$/i.test(id.hair.current.colour||'')){
      var hair=tile('Hair',id.hair.current.name),swatch=el('span','tag','');swatch.style.background=id.hair.current.colour;swatch.style.width='23px';swatch.style.height='18px';hair.appendChild(swatch);
    }
    facts.appendChild(tiles);layout.appendChild(facts);elBody.appendChild(layout);
  }
  function draw(force) {
    if (!root) return;
    var list = tabs();
    if (!tabOf(tab)) {
      cancelLeave();
      tab = list.length ? list[0].key : '';
    }
    var t = tabOf(tab);
    var grouped = !!(character && !character.creating);
    syncPortrait();
    root.className = shown ? 'on' + (grouped ? ' grouped' : '') + (portraitWanted&&portraitLive?' portrait-live':'') : '';
    var pending = grouped && window.thornswoodParty && window.thornswoodParty.requestCount ? window.thornswoodParty.requestCount() : 0;
    inboxButton.textContent = pending ? 'Inbox (' + pending + ')' : 'Inbox';
    headingWho.textContent = grouped && character.identity ? String(character.identity.name) + '  #' + character.identity.profile : '';
    drawSearch();
    var key = JSON.stringify([tab, list, tab === 'settings' ? [character && character.firstStepsAvailable, !!(character && character.firstSteps)] : null, (tab === 'office' || t && t.officeTool) ? office : ((tab === 'identity' || tab === 'records' || tab === 'purse' || tab === 'health' || tab === 'staff-contracts' || (t && t.source==='quests')) ? character : (tab==='events'||tab==='staff-events')?events:view && view.at)]);
    groupsNav.textContent = sectionsNav.textContent = elNav.textContent = '';
    if (grouped && t) {
      selectedGroup = t.group; selectedSection = t.section;
      var groups = [];
      list.forEach(function (item) { if (groups.indexOf(item.group) < 0) groups.push(item.group); });
      groups.forEach(function (group) {
        var first = list.filter(function (item) { return item.group === group; })[0].key;
        navButton(groupsNav, group, selectedGroup === group, 'data-group', function () { choose(first); });
      });
      list = list.filter(function (item) { return item.group === selectedGroup; });
      var sections = [];
      list.forEach(function (item) { if (sections.indexOf(item.section) < 0) sections.push(item.section); });
      sectionsNav.style.display = sections.length > 1 ? '' : 'none';
      sections.forEach(function (sectionName) {
        var first = list.filter(function (item) { return item.section === sectionName; })[0].key;
        navButton(sectionsNav, sectionName, selectedSection === sectionName, 'data-section', function () { choose(first); });
      });
      list = list.filter(function (item) { return item.section === selectedSection; });
    }
    var drawnFamilies = [];
    list.forEach(function (item) {
      var family = grouped ? ruleFamily(item.key) : '';
      if (family && drawnFamilies.indexOf(family) >= 0) return;
      if (family) drawnFamilies.push(family);
      var b = navButton(elNav, family || item.label, family ? ruleFamily(tab) === family : item.key === tab, 'data-tab', function () { if (!family || ruleFamily(tab) !== family) choose(item.key); });
      b.setAttribute('data-tab', item.key);
      if (item.key === 'office') b.appendChild(el('span', 'sum', officeSummary()));
      else if (!item.ready && !family) b.appendChild(el('span', 'later', 'later'));
    });
    elNav.style.display = grouped && elNav.children.length === 1 ? 'none' : '';
    if (!force && (key === drawnKey || portraitDrag && tab==='identity')) { drawFoot(); return; }
    drawnKey = key;
    var api = t && embeddedApi(t.source);
    if (api && api.attachEsc) {
      unmountEngine(); resetOfficeArm();
      if (currentEmbedded && currentEmbedded.api === api && currentEmbedded.key === t.key) {
        if (t.source === 'settings' && api.refresh) api.refresh();
        drawFoot(); return;
      }
      if (!currentEmbedded || currentEmbedded.api !== api) {
        detachEmbedded(); elBody.textContent = ''; elBody.className = 'body embedded-body';
      }
      if (api.attachEsc(elBody, t.sub)) {
        currentEmbedded = {api:api,key:t.key};
        if (t.source === 'party' || t.source === 'journal') net('/party refresh');
        if (t.source === 'settings') tell('settings');
        drawFoot(); return;
      }
    }
    detachEmbedded();
    if (t && t.ready && t.via === 'panel') { mountEngine(t.key); drawFoot(); return; }
    unmountEngine();
    resetOfficeArm();
    elBody.textContent = '';
    if (!t) elBody.appendChild(el('p', 'lead', 'There is nothing on this menu for you.'));
    else if (t.via === 'roles') rolesView();
    else if (t.via === 'playerBase') playerBaseView();
    else if (t.via === 'combatRules') combatRulesView();
    else if (t.via === 'fees') feeRulesView();
    else if (t.via === 'restart') restartView();
    else if (t.via === 'health') serverHealthView();
    else if (t.via === 'record') staffRecordView();
    else if (t.via === 'reports') reportsView();
    else if (t.via === 'tradeLog') tradeLogView();
    else if (t.source === 'identity') identityView();
    else if(t.source==='events'||t.source==='staff-events')eventsView(t.source==='staff-events');
    else if(t.source==='staff-world')staffWorldView(t.sub);
    else if (t.source === 'records') personalRecordView();
    else if(t.source==='purse')purseView();
    else if (t.source === 'health') healthView();
    else if (t.source === 'quests') questsView();
    else if (t.source === 'contracts') staffContractsView();
    else if (t.officeTool) staffOfficeTool(t.officeTool);
    else if (t.key === 'office') {
      elBody.appendChild(el('p', 'lead', 'The offices your Discord roles give you. The Jarl of a hold names its Court, its Steward and ' +
        'its Guards. A steward ends a claim and sets the rent at a door, and moves their hold\'s notice board. A guard keeps the ' +
        'cells of their hold\'s jail. Staff hold no office, but end a claim and set the rent at any door, and have every staff ' +
        'tool here; each press is logged for staff.'));
      drawOffice();
    } else if (!t.ready) {
      var ruleNav = ruleSubnav(t.key);
      if (ruleNav) elBody.appendChild(ruleNav);
      drawLater(t);
    }
    else drawSettings(t.key);
    drawFoot();
  }

  function open() {
    if (!tabs().length) return;
    build();
    if (!shown) {
      shown = true;
      status = ''; statusKind = '';
      draw(true);
      keepLive();
      if(tab!=='purse'&&tab!=='skill-body')net('/pick refresh');
      eventSend(['view']);
      if(tab==='staff-record')requestRecord();
      else if(tab==='staff-reports')requestReports();
      else if(tab==='staff-trade-log'){requestTradeLog();draw(true);}
      else if(tabOf(tab)&&tabOf(tab).source==='staff-world')net('/staffworld '+tabOf(tab).sub+' view');
      else if (view && Array.isArray(view.tabs) && view.tabs.length) net('/menustaff view');
      if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2'));
      tell('opened');
    } else draw(true);
  }
  function openExisting(source, sub) {
    if (!character || character.creating) return false;
    var list = tabs().filter(function (item) { return item.source === source; });
    var target = list.filter(function (item) { return item.sub === sub; })[0];
    if (!target) target = list.filter(function (item) { return item.key === source; })[0] || list[0];
    if (!target) return false;
    if (shown) choose(target.key);
    else { tab = target.key; open(); }
    if (source === 'help' && sub && currentEmbedded && currentEmbedded.key === target.key) currentEmbedded.api.attachEsc(elBody, sub);
    return true;
  }
  /* Forced close is also used by the front when the world unloads. */
  function close(how) {
    if(questClockTimer&&typeof clearInterval==='function')clearInterval(questClockTimer);questClockTimer=0;
    if(questRefreshTimer&&typeof clearInterval==='function')clearInterval(questRefreshTimer);questRefreshTimer=0;
    if (!shown) {closeDestinationMap();return;}
    var oldTab=tabOf(tab);if(oldTab&&oldTab.source==='staff-world')net('/staffworld '+oldTab.sub+' close');
    if(jailClockTimer&&typeof clearInterval==='function')clearInterval(jailClockTimer);jailClockTimer=0;
    boardPlacement=null;warDraft=null;shown = false;syncPortrait();
    if(liveTimer&&typeof clearInterval==='function')clearInterval(liveTimer);liveTimer=0;
    cancelLeave(); detachEmbedded(); unmountEngine();
    resetOfficeArm();
    if (root) root.className = '';
    searchBox.value = ''; drawSearch();
    tell('closed');
    if (how) tell(how);
  }
  function requestClose(how) { whenLeave(function () { close(how); }); }

  document.addEventListener('keydown', function (ev) {
    if(destinationPanel&&ev.key==='Escape'){ev.preventDefault();closeDestinationMap();return;}
    if (!shown || ev.defaultPrevented || ev.repeat) return;
    if(boardPlacement&&!leaveChoice&&(!ev.target||!['INPUT','TEXTAREA','SELECT'].includes(ev.target.tagName))){
      var key=String(ev.key||'').toLowerCase();
      if(['z','x','c','enter'].includes(key)){ev.preventDefault();if(key==='enter')setBoardPosition();else turnBoard(key==='z'?-5:key==='x'?180:5);return;}
      if(key==='escape'){ev.preventDefault();boardPlacement=null;draw(true);return;}
    }
    if (ev.key === 'Escape') { if (ev.preventDefault) ev.preventDefault(); if (leaveChoice) cancelLeave(); else requestClose('escape'); }
  });

  window.thornswoodMenu = {
    open: open,
    showAnnouncement:showAnnouncement,
    openExisting: openExisting,
    setLook: function (v) {
      if (!v || typeof v !== 'object') return;
      look = {theme:Math.max(0,Math.min(3,Number(v.theme)||0)),text:Math.max(11,Math.min(22,Number(v.text)||13)),
        opacity:Math.max(70,Math.min(100,Number(v.opacity)||100)),corners:Math.max(0,Math.min(16,Number(v.corners)||0)),
        width:Math.max(900,Math.min(1600,Number(v.width)||1180))};
      applyLook();
    },
    reasonAction: reasonAction,
    durationReason: durationReason,
    confirmChoice: confirmChoice,
    availableTabs: function () { return character && !character.creating ? tabs().map(function (t) {
      return {key:t.key,label:t.label,group:t.group};
    }) : []; },
    openTab: function (key) {
      if (!character || character.creating || !tabOf(key)) return false;
      if (shown) choose(key); else { tab = key; open(); }
      return true;
    },
    setQuestBearing:setQuestBearing,
    showDestinationMap:showDestinationMap,
    closeDestinationMap:closeDestinationMap,
    firstStepsState: function () {
      return character && character.firstStepsAvailable ? (character.firstSteps ? 'shown' : 'hidden') : '';
    },
    firstSteps: function (show) { net('/pick firststeps ' + (show ? 'show' : 'hide')); },
    refreshTabs: function () { sayHas(); if (shown) draw(false); },
    revokeDungeonStaff:function(){if(character){character.dungeonStaff=false;sayHas();if(shown)draw(true);}},
    requestClose: function () { requestClose(''); },
    setPortrait: function(profile,live){
      if(Number(profile)!==portraitWanted||!shown||tab!=='identity'||portraitLive===!!live)return;
      portraitLive=!!live;portraitDrag=null;
      if(root){root.classList.toggle('portrait-live',portraitLive);var picture=root.querySelector('.identity-picture');if(picture)picture.tabIndex=portraitLive?0:-1;}
    },
    setCharacter: function (c) {
      var had = character && !character.creating;
      var previousProfile=character&&character.identity&&character.identity.profile;
      if(!c||!character||!c.identity||!character.identity||c.identity.profile!==character.identity.profile||!c.staffWorld&&!c.staffWorldRules){staffWorldData=null;announcementText='';announcementWhen='';discordText='';discordWhen='';discordIntent=null;relayIntent=null;typed['staff-npcs']={};}
      if(c&&staffWorldData&&(staffWorldData.tab==='npcs'?(c.staffWorldRules===undefined?!c.staffWorld:!c.staffWorldRules):!c.staffWorld)){staffWorldData=null;}
      if(c&&!(c.staffWorldRules===undefined?c.staffWorld:c.staffWorldRules))typed['staff-npcs']={};
      if(c&&!c.staffWorld){announcementText='';announcementWhen='';discordText='';discordWhen='';discordIntent=null;relayIntent=null;}
      character = c && typeof c === 'object' ? c : null;
      if(!character||character.creating||!character.identity||Number(character.identity.profile)!==Number(previousProfile)){
        if(view)view.tradeLog=null;tradeDetails=-1;tradeRequested=0;tradeFilters={q:'',flagged:false,days:1,kind:''};
      }
      if(!character||character.creating||(!had)||(events&&events.profile&&character.identity&&events.profile!==character.identity.profile)){events=null;eventSelected='';eventPerson='';eventItem='';eventDraft={title:'',place:'',details:'',when:''};eventQuery='';eventCount='1';}
      if (!had && character && !character.creating) tab = character.firstSteps ? 'start' : (character.identity ? 'identity' : '');
      sayHas();
      if (shown) draw(false);
    },
    close: function () { close(''); },
    toggle: function () { if (shown) requestClose(''); else open(); },
    isOpen: function () { return shown||!!destinationPanel; },
    has: function () { return tabs().length > 0; },
    setStaffWorld:function(v){
      if(!v||!character||character.creating||!character.identity||Number(v.profile)!==Number(character.identity.profile))return;
      if(!v.allowed){if(v.tab==='npcs'){character.staffWorldRules=false;typed['staff-npcs']={};}else{character.staffWorld=false;announcementText='';announcementWhen='';discordText='';discordWhen='';discordIntent=null;relayIntent=null;}staffWorldData=null;sayHas();if(shown)draw(true);return;}
      if(v.said&&v.tab==='announcements'&&(v.said.indexOf('Sent to ')===0||v.said==='That announcement was already sent.'||v.said==='Announcement scheduled.')){announcementText='';announcementWhen='';}
      if(v.tab==='announcements'&&discordIntent&&String(v.said||'').indexOf('Discord request refused. ')===0)discordIntent=null;
      if(v.tab==='announcements'&&discordIntent&&(v.said==='Discord announcement accepted.'||v.discord&&Array.isArray(v.discord.rows)&&(v.discord.target||v.server)===discordIntent.target&&v.discord.rows.some(r=>r.id===discordIntent.id))){
        discordText='';discordWhen='';discordIntent=null;
      }
      if(v.tab==='announcements'&&relayIntent&&v.relay&&v.relay.target===relayIntent.target&&Array.isArray(v.relay.rows)&&v.relay.rows.some(r=>r.id===relayIntent.id))relayIntent=null;
      if(v.tab==='announcements'&&relayIntent&&String(v.said||'').indexOf('Game announcement refused. ')===0)relayIntent=null;
      if(v.tab==='npcs'&&(!v.admin||v.said==='World NPC rule saved.'))typed['staff-npcs']={};
      staffWorldData=v;if(shown&&tabOf(tab)&&tabOf(tab).source==='staff-world')draw(true);
    },
    setEvents:function(v){
      if(!v||!character||character.creating||!character.identity||Number(v.profile)!==Number(character.identity.profile))return;
      events=v; if(!events.staff){eventPerson='';eventItem='';}
      sayHas();if(shown)draw(false);
    },
    setData: function (v) {
      var previousRecord=view&&view.record,priorPersonal=view&&view.personalRecord,previousTrade=view&&view.tradeLog;
      view = (v && typeof v === 'object') ? v : null;
      if(view&&Array.isArray(view.tabs)&&view.tabs.some(function(t){return t.key==='staff-record';})){if(!view.record&&previousRecord)view.record=previousRecord;if(!view.personalRecord&&priorPersonal)view.personalRecord=priorPersonal;}
      if(!view||!Array.isArray(view.tabs)||!view.tabs.some(function(t){return t.key==='staff-reports';}))selectedReport='';
      if(view&&Array.isArray(view.tabs)&&view.tabs.some(t=>t.key==='staff-trade-log')){if(!view.tradeLog&&previousTrade)view.tradeLog=previousTrade;}
      else {tradeDetails=-1;tradeRequested=0;tradeFilters={q:'',flagged:false,days:1,kind:''};}
      if(!view||!view.roles){delete typed.roles;roleDraftRevision=rolePendingRevision=null;}
      if(!view||!view.feeRules){delete typed['fee-rules'];feePending=null;}
      if (view && view.said) { status = ''; statusKind = ''; }
      sayHas();
      if (shown) draw(false);
    },
    setOffice: function (o) {
      var next = (o && typeof o === 'object' && !Array.isArray(o)) ? o : null;
      // Kept as its own copy: what the K view holds may change under it, and only a new view redraws the tab.
      var text = JSON.stringify(next);
      if (text === officeText) return;
      officeText = text;
      office = next ? JSON.parse(text) : null;
      downAt = Date.now();
      sayHas();
      if (shown) draw(false);
    }
  };
  tell('ready');
})();
