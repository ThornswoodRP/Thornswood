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
               key or the view it names, 'via:<via>' for a tab the server menu block sent, or
               'from:<source>' for one thornswood-menu-tabs.js adds
    tools      which staff tools of the K view's officePage it draws,
               { '<tool>': function (officePage) }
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
    leaveChoice: null        // the box asking for a yes or a reason, while it is up
  };

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'menu:' + what); }
    catch (e) { /* no plugin to tell, outside the game: nothing holds the keyboard for it */ }
  }
  function net(line, mustAccept) {
    try {
      var chat = window.thornswoodNet;
      if (!chat || !chat.say) return false;
      // Only a caller about to give up a draft needs proof of acceptance.
      // Chat answers false both for refusals and for lines held until reconnection.
      var before = mustAccept === true && chat.state && chat.state().enqueued;
      var sent = window.thornswoodNet.say(line);
      return mustAccept !== true || sent === true || (typeof before === 'number' && chat.state().enqueued > before);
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
  /* What the last press came to, over the foot of the page. Nothing to say, nothing drawn. */
  function drawFoot() {
    if (!S.elStatus) return;
    S.elStatus.className = 'menu-status' + (S.statusKind ? ' ' + S.statusKind : '');
    S.elStatus.textContent = S.status;
  }
  /*
    THE LOOK. The colours, sizes and controls are thornswood-theme.js's, under
    the menu's root; these are the frame's own rules and the pages'. A colour is
    always a name (--acc, --dim), so a theme reaches all of it. A button
    under the arrow and one pressed are the theme's (TOUCH), and there are no
    transitions.
  */
  var THEME = window.thornswoodTheme;
  function rules(root, text) {
    return text.trim().split('\n').map(function (line) {
      line = line.trim();
      if (line.charAt(0) === '@') return line.split('&').join(root);
      var at = line.indexOf('{');
      return line.slice(0, at).split(',').map(function (s) { return s.split('&').join(root); }).join(',') + line.slice(at);
    }).join('\n');
  }
  var styles = [THEME.css('#' + ID), rules('#' + ID, [
    '&{position:fixed;inset:0;z-index:2147483000;display:none;--menu-veil:var(--veil);background:var(--menu-veil)}',
    '&.on{display:grid;place-items:center;place-content:center}',
    '&>.panel{position:relative;box-sizing:border-box;display:flex;flex-direction:column;width:calc(var(--width)*var(--wide,1));max-width:calc(var(--sw,100vw) - 72px);height:calc((var(--sh,100vh) - 72px)*var(--tall,1));max-height:calc(var(--sh,100vh) - 72px);padding:4px 26px 0;border-radius:calc(var(--round) + 4px);--menu-win:linear-gradient(180deg,var(--win1),var(--win2));background:var(--menu-win);box-shadow:0 30px 90px rgba(0,0,0,.65),inset 0 0 0 1px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.05)}',

    '&>.panel>h2{position:relative;z-index:6;flex:none;display:flex;align-items:center;gap:14px;height:58px;margin:0;padding:0;border:0;color:var(--bright);font:400 calc(var(--size,15px) + 5px) var(--head);letter-spacing:.14em;font-variant:small-caps}',
    '& .menu-who,& .tab-search,& .menu-round{font-variant:normal;letter-spacing:normal}',
    '& .menu-who{color:var(--dim);font:max(12px,calc(var(--size) - .5px)) var(--font)}',
    '& .tab-search{position:relative;margin-left:auto}',
    '& .tab-search input[type=search]{width:300px;max-width:calc(var(--sw,100vw)*.35);height:32px;padding:0 12px 0 34px;border-radius:999px}',
    '& .tab-search svg{position:absolute;left:12px;top:9px;width:14px;height:14px;fill:none;stroke:var(--dim);stroke-width:2;pointer-events:none}',
    '& .tab-search input[type=search]:focus{border-color:var(--edge)}',
    '& .menu-round{position:relative;display:grid;place-items:center;flex:none;box-sizing:border-box;width:34px;height:34px;margin:0;padding:0;border:1px solid var(--line);border-radius:999px;background:var(--panel);cursor:pointer}',
    '& .menu-round.on{border-color:var(--edge);background:var(--accsoft)}',
    '& .menu-icon{display:contents}',
    '& .menu-round svg{width:16px;height:16px;fill:none;stroke:var(--text);stroke-width:1.8}',
    '& .menu-badge{position:absolute;top:-4px;right:-4px;min-width:17px;height:17px;box-sizing:border-box;padding:0 5px;border-radius:999px;background:var(--bad);color:var(--bg2);font:700 12px/17px "Segoe UI",sans-serif;text-align:center}',
    '& .menu-badge:empty{display:none}',

    '& .menu-pop{position:absolute;top:46px;right:0;z-index:7;box-sizing:border-box;max-height:calc(var(--sh,100vh)*.70);overflow:auto;padding:6px 0;border:1px solid var(--edge);border-radius:var(--round);background:var(--bg1);box-shadow:0 18px 50px rgba(0,0,0,.6);color:var(--text);font:var(--size)/1.45 var(--font);font-variant:normal;letter-spacing:normal}',
    '& .menu-pop:empty{display:none}',
    '& .tab-search-results{width:300px}',
    '& .tab-search-results .lbl{padding:8px 14px 4px}',
    '& .tab-search-results button{display:flex;justify-content:space-between;gap:12px;width:100%;margin:0;padding:6px 14px;border:0;background:none;color:var(--bright);font:inherit;text-align:left;cursor:pointer}',
    '& .tab-search-results button .faint{font-size:max(12px,calc(var(--size,15px) - 2px));white-space:nowrap}',
    '& .menu-inbox-box{width:420px}',
    '& .menu-inbox-box .menu-pop-head{display:flex;align-items:center;justify-content:space-between;padding:8px 16px 10px;border-bottom:1px solid var(--line2);color:var(--bright);font:calc(var(--size,15px) + 2px) var(--head)}',
    '& .menu-inbox-box .reqs{padding:8px 16px}',
    '& .req{display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--line2)}',
    '& .req:last-child{border-bottom:0}',
    '& .req>div{flex:1;min-width:0}',
    '& .req b{color:var(--bright);font-weight:600}',
    '& .req .left{min-width:40px;color:var(--acc);text-align:right;font-variant-numeric:tabular-nums}',
    '& .timebar{display:block;height:4px;margin-top:5px;border-radius:999px;background:rgba(127,127,127,.2);overflow:hidden}',
    '& .timebar i{display:block;height:100%;background:linear-gradient(90deg,var(--acc2),var(--acc))}',

    '& .group-nav,& .section-nav,&>.panel>.nav{flex:none;display:flex;flex-wrap:wrap}',
    '& .group-nav:empty,& .section-nav:empty,&>.panel>.nav:empty{display:none}',
    '& .group-nav button,& .section-nav button,&>.panel>.nav>button{flex:none;margin:0;border:0;background:none;color:var(--dim);white-space:nowrap;cursor:pointer}',
    '& .group-nav{gap:6px;border-bottom:1px solid var(--rowline)}',
    '& .group-nav button{display:flex;flex-direction:column;align-items:center;gap:3px;min-width:92px;padding:6px 16px 9px;font:max(12px,calc(var(--size) + 2px)) var(--head);letter-spacing:.04em}',
        '& .group-nav button.on{color:var(--bright);background:linear-gradient(90deg,transparent,var(--acc),transparent) 12px 100%/calc(100% - 24px) 2px no-repeat}',
    // Drawn before the word, added after it: the button's own text stays its name.
    '& .group-nav .menu-icon,& .section-nav .menu-icon{display:block;order:-1}',
    '& .group-nav svg{display:block;width:26px;height:26px;fill:var(--acc)}',
    // Staff is a button at the far end, not one more tab.
    '& .group-nav button[data-group="Staff"]{flex-direction:row;gap:8px;align-self:center;min-width:0;margin-left:auto;padding:7px 18px;border:1px solid var(--mainline);border-radius:var(--round);background:linear-gradient(180deg,var(--main1),var(--main2));color:var(--main-ink);font-weight:600}',
    '& .group-nav button[data-group="Staff"].on{box-shadow:0 0 0 2px var(--accline)}',
    '& .group-nav button[data-group="Staff"] svg{width:18px;height:18px;fill:currentColor}',
    '& .section-nav{gap:4px;padding:10px 0;border-bottom:1px solid var(--rowline)}',
    '& .section-nav button{padding:6px 14px;border:1px solid transparent;border-radius:999px;font:max(12px,calc(var(--size) - .5px)) var(--font)}',
    '& .section-nav button.on{border-color:var(--edge);background:var(--accsoft);color:var(--bright)}',
    '&>.panel>.nav{gap:6px;padding:8px 0;border-bottom:1px solid var(--rowline)}',
    '&>.panel>.nav>button{padding:5px 12px;border:1px solid transparent;border-radius:var(--round);font:var(--size) var(--font)}',
    '&>.panel>.nav>button.on{border-color:var(--edge);background:var(--accsoft);color:var(--bright)}',
    '&>.panel>.nav .later{margin-left:5px;color:var(--ok);font-size:max(12px,calc(var(--size,15px) - 2px))}',
    '&>.panel>.body{flex:1;min-height:0;display:flex;flex-direction:column;gap:12px;overflow:auto;padding:16px 0 18px}',
    '& .menu-foot{flex:none;display:flex;justify-content:flex-end;padding:10px 0 20px;border-top:1px solid var(--rowline)}',
    '&>.panel>.body>*{flex-shrink:0}',

    '& .menu-status{position:absolute;left:50%;bottom:68px;z-index:8;max-width:80%;box-sizing:border-box;transform:translateX(-50%);padding:10px 16px;border:1px solid var(--edge);border-radius:var(--round);background:var(--bg1);color:var(--bright)}',
    '& .menu-status:empty{display:none}',
    '& .menu-status.no{border-color:var(--bad);color:var(--bad)}',
    '& .menu-status.ok{border-color:var(--ok);color:var(--ok)}',

    '& .lead,& .card .desc,& .card .inn,& .desc{margin:0;color:var(--dim);line-height:1.5}',
    '& .said{padding:8px 12px;border:1px solid var(--edge);border-radius:var(--round);background:var(--accsoft);color:var(--bright)}',
    '& .said.no{border-color:var(--bad);color:var(--bad)}',
    '& .cards{display:grid;gap:12px}',
    '& .card.mine{border-color:var(--ok)}',
    '& .card>.name{display:flex;align-items:baseline;gap:12px;color:var(--bright);font:max(12px,calc(var(--size) + 1px)) var(--head)}',
    '& td input{width:90px}',
    '& .row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}',
    '& .tag{display:inline-flex;align-items:center;height:21px;margin-left:6px;padding:0 8px;border-radius:999px;background:var(--panel2);color:var(--text);font-size:max(12px,calc(var(--size,15px) - 2px));white-space:nowrap}',
    '& .tsinput{width:min(65%,580px)}',
    '& .rule-subnav{display:flex;flex-wrap:wrap;gap:8px}',
    '& .rule-subnav.chips{gap:6px}',

    /* A panel of its own standing in the menu: its box is the page, and its title, foot and close button are the menu's. */
    '& .embedded-body{overflow:hidden}',
    '& .esc-embedded{position:relative!important;inset:auto!important;z-index:auto!important;display:block!important;width:100%!important;height:100%!important;min-height:0;background:none!important;color:var(--text);font:var(--size) var(--font)}',
    '& .esc-embedded>.panel{width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;transform:none!important;border:0!important;outline:0!important;background:none!important;box-shadow:none!important}',
    '& .esc-embedded>.panel>h2,& .esc-embedded>.panel>.head,& .esc-embedded>.panel>.ts-thorns{display:none!important}',
    '& .esc-embedded [data-act="help"],& .esc-embedded [data-act="settings"],& .esc-embedded [data-act="close"],& .esc-embedded button[id$="-close"],& .esc-embedded button[id$="-settings"],& .esc-embedded button[id$="-help"]{display:none!important}',
    '& #ts-party>.panel,& #ts-journal>.panel{grid-template-rows:minmax(0,1fr)}',
    '& #ts-party>.panel>.foot,& #ts-journal>.panel>.foot{display:none}',
    '& .esc-embedded:not(.themed)>.panel button{min-height:26px;padding:3px 10px;border-color:var(--line);border-radius:max(2px,calc(var(--round) - 2px));background:var(--panel2);color:var(--bright);font:max(12px,calc(var(--size) - .5px)) var(--font);letter-spacing:normal;text-transform:none}',
    '& .esc-embedded:not(.themed)>.panel button.go,& .esc-embedded:not(.themed)>.panel button.on,& .esc-embedded:not(.themed)>.panel button.primary,& .esc-embedded:not(.themed)>.panel button.mine{border-color:var(--acc2);background:linear-gradient(180deg,var(--acc),var(--acc2));color:var(--acc-ink);font-weight:600}',
    '& .esc-embedded:not(.themed) h3{color:var(--acc);font:max(12px,calc(var(--size) + 1px)) var(--head);letter-spacing:normal;text-transform:none}',
    '& .esc-embedded:not(.themed) input,& .esc-embedded:not(.themed) select,& .esc-embedded:not(.themed) textarea{border-color:var(--line);background:var(--field);color:var(--bright)}',
    '& .esc-embedded:not(.themed)>.panel>.body{padding:0;color:var(--text);font:var(--size) var(--font)}',
    '& .esc-embedded .panel .row{margin:0}',
    '& #ts-party>.panel>.body{gap:10px}',
    '& #ts-party>.panel .row{gap:10px;min-height:34px;padding:4px 10px;border-width:0 0 1px;border-color:var(--line2);background:none}',
    '& #ts-party>.panel .row .nm{font-size:inherit}',
    '& #ts-party>.panel .row .dot{width:8px;height:8px;border-radius:50%}',
    '& #ts-party>.panel .row .nm small{color:var(--dim);font-size:max(12px,calc(var(--size,15px) - 2px))}',
    '& #ts-party>.panel .row .tools{gap:5px}'
  ].join('\n'))];
  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function officeSay(line) {
    if (window.thornswoodNet && window.thornswoodNet.say) window.thornswoodNet.say(line);
    S.status = 'Sent.'; S.statusKind = '';
    drawFoot();
  }
  /* True while the mouse is down on something in root: draw then runs once the click is over (thornswood-bridge.js, A PRESS IS FINISHED). */
  function pressed(root, draw) {
    var d = window.thornswoodDialog;
    return !!(d && d.pressed && d.pressed(root, draw));
  }
  /* A question over a menu, the Esc menu's unless another root is named, with the border the menus have. */
  function over(layer, card, root) {
    layer.appendChild(card);
    (root || S.root).appendChild(layer);
    if (window.thornswoodThorns) window.thornswoodThorns.put(card, {size: 0.42, foot: false});
  }
  function confirmChoice(title, warning, run) {
    cancelLeave();
    S.leaveChoice = el('div','menu-leave');
    var card = el('div','card'); card.appendChild(el('div','name',title)); card.appendChild(el('p','desc',warning));
    var row = el('div','row'), back = el('button','tsbtn','Back'), confirm = el('button','tsbtn primary','Confirm');
    back.onclick = cancelLeave;
    confirm.onclick = function () { cancelLeave(); run(); };
    row.appendChild(back); row.appendChild(confirm); card.appendChild(row); over(S.leaveChoice, card); back.focus();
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
    row.appendChild(back); row.appendChild(confirm); card.appendChild(row); over(S.leaveChoice, card); reason.focus();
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
    row.appendChild(back);row.appendChild(confirm);card.appendChild(row);over(S.leaveChoice, card);reason.focus();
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
    confirmChoice: confirmChoice, over: over, pressed: pressed,
    reasonAction: reasonAction, durationReason: durationReason, cancelLeave: cancelLeave, navButton: navButton
  };
  // The frame is the last file in, so a page asks it through here.
  ['draw', 'choose', 'tabOf', 'whenLeave', 'close', 'requestClose', 'refresh'].forEach(function (name) {
    K[name] = function () { return K.frame[name].apply(null, arguments); };
  });
})();
