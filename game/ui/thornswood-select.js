'use strict';
/*
  Who are you today. The character choice at the game's main menu.

  Asked for by Patrick on 20 September: pick your character in the game, the
  way the other servers do, and not in the launcher. The launcher writes the
  list of this install's characters to Data/Platform/thornswood-characters.json
  before Play; thornswood-front.js reads it at the main menu, puts it on
  window.THORNSWOOD_SELECT and fetches this file into the page.

  THE SLOTS, Patrick's spec the same evening: just the character slots, two
  by default, three for a Patreon tier or a Gamemaster (the site decides and
  the launcher passes "slots"). A taken slot is the character's name, big,
  and under it the last location, the hours played and the last time, with a
  delete icon. An empty slot prompts to make a new character.

  CLICK MEANS GO, Patrick later the same day: "if you click on one that's the
  one you go to and doesn't require a confirm button at the bottom". A click
  on a taken slot plays that character at once and a click on an empty slot
  makes a new one at once; there is no Play bar. The keys stay: up, down or
  a number lights a slot, Enter plays the lit one, Delete asks to forget it.
  They only count while the game is the window Windows is sending keys to,
  see keysCount below, because keys typed into another program reach this
  page and were taking people past the start screen. The slots are fixed by
  number too, see slots() below.

  The pick is one message, to skymp5-client rather than to our plugin:

      window.skyrimPlatform.sendMessage('thornswood', 'select', profileId)

  The client (our fork, gameData.chooseAtMenu) has been waiting at the menu
  for exactly that and logs in as that profile. thornswood-front.js hears the
  same message and writes the choice to disk for the launcher, which fetches
  the voice token for it and keeps the books. A delete is a line to the
  plugin, 'select:forget <request>', which the launcher reads the same way and
  requests deletion with typed confirmation. The site retires the number
  and the selected server releases the character and holdings at restart.

  MUSIC: the launcher passes a file name when the build carries the theme,
  and the page plays it on a loop from the menu through the loading screen.
  The page is reloaded once the world is up, which is what stops it. This was
  dev only until 22 September, when the final track arrived and went to main.

  Same rule as every overlay: nothing calls loadUrl, this mounts itself and
  hides itself. Same look as the K panel next door.
*/

(function () {
  if (window.thornswoodSelect) return;

  var LIST = window.THORNSWOOD_SELECT;
  if (!LIST || !Array.isArray(LIST.characters)) return;

  var chars = LIST.characters.slice();
  var spare = Number(LIST.spare) || 0;
  var last = Number(LIST.last) || 0;
  var SLOTS = Math.max(1, Number(LIST.slots) || 2);
  var at = 0;
  var sent = false;
  var asking = 0;        // the profile id a delete is being confirmed for, or 0
  var forgetText = '';
  var previewProfile = 0;
  var askedAt = 0;       // when the confirm box went up
  var quitting = false;  // Close the game is being asked about

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'select:' + what); } catch (e) { }
  }

  /*
    Kept plain on purpose: no transitions. The lit slot is lit by a click or a
    key and nothing else. What the arrow is on lights up as in every menu
    (thornswood-theme.js, TOUCH). The first three cuts of this page died as the
    mouse moved over them, and hover styles were blamed without a measurement;
    the notice board, the wheel and the chat have had them since. If it ever
    happens again, "alive" below stops and the plugin says so in its log.
  */
  // Change character reuses the page. Keep the choice above the last
  // character's invitations, action bar and map date, but below the load
  // screen. The gone rule releases it when play begins (#4615).
  var G = window.thornswoodTheme.GREEN; // the colours, D'ren's
  var css = [
    '#ts-select{position:fixed;inset:0;z-index:2147483600;display:flex;align-items:center;justify-content:center;',
    'background:#0b0907;font:13px/1.5 ' + G.font + ';color:#d9cfb4;user-select:none;pointer-events:auto}',
    '#ts-select.gone{display:none}',
    '#ts-select.joining{display:none}',
    '#ts-select.preview-live{background:transparent;justify-content:flex-end;padding-right:3vw}',
    '#ts-select.preview-live .bg,#ts-select.preview-live .shade{display:none}',
    '#ts-select *{box-sizing:border-box}',
    // the painting behind everything: the loop when it plays, the still under it.
    // Djinn, 1 October: shown at its own size and centred, no zoom or drift,
    // so the art is never cropped or rescaled and the scroll on the ledge
    // lines up with the painting (undoes the zoom added for #609).
    '#ts-select .bg{position:absolute;inset:0;z-index:0;background:#0b0907 center/cover no-repeat}',
    '#ts-select .bg video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}',
    '#ts-select .shade{position:absolute;inset:0;z-index:0;',
    'background:radial-gradient(ellipse at center,rgba(0,0,0,0) 0%,rgba(0,0,0,.15) 100%)}',
    // D'ren's picture, measured (25 Dec, #10377): every size here is a pixel
    // of that picture on a screen 1080 high, where the box takes nine tenths of
    // the height, and thornswood-scale.js takes it to any other screen. Its
    // text is in the game's own two fonts, and its background is our painting.
    // On a smaller window the whole box is scaled down, so nothing is laid out anew.
    // The box ends in the middle of the vine (thornswood-thorns.js); the thin
    // cream line runs on both sides of it, seven pixels out and in.
    '#ts-select .panel{position:relative;z-index:1;width:1423px;max-height:988px;--over:46px;display:flex;flex-direction:column;',
    'transform-origin:center center;padding:36px 36px 17px;font-size:22px;color:' + G.text + ';text-shadow:0 2px 4px rgba(0,0,0,.75),0 0 2px rgba(0,0,0,.6)}',
    '#ts-select .panel::before,#ts-select .panel::after{content:"";position:absolute;pointer-events:none;border:1.5px solid ' + G.edge + ';box-shadow:0 0 0 1.5px rgba(8,14,9,.85),inset 0 0 0 1.5px rgba(8,14,9,.85)}',
    '#ts-select .panel::before{inset:-7px;z-index:-1;border-radius:46px;background:linear-gradient(180deg,' + G.glass1 + ',' + G.glass2 + ')}',
    '#ts-select .panel::after{inset:7px;border-radius:36px}',
    // With the live character standing on the left, a narrower box in the right half.
    '#ts-select.preview-live .panel{--room:.49;width:1100px;transform-origin:right center}',
    '#ts-select .head{display:flex;align-items:flex-end;gap:20px;margin-bottom:18px}',
    // Over the brightest of the painting's sky, so the words keep 4.5 to 1.
    '#ts-select .head,#ts-select .line{text-shadow:0 2px 4px rgba(0,0,0,.8),0 0 9px rgba(0,0,0,.75),0 0 20px rgba(0,0,0,.6)}',
    '#ts-select .eyebrow{font-size:22px;font-weight:600;line-height:22px;letter-spacing:.125em;text-transform:uppercase;color:' + G.dim + '}',
    '#ts-select .title{font-family:' + G.head + ';font-size:64.5px;line-height:80px;-webkit-text-stroke:.8px ' + G.bright + ';color:' + G.bright + '}',
    '#ts-select .count{margin-left:auto;padding-bottom:8px;font-size:22px;font-weight:600;letter-spacing:.17em;text-transform:uppercase;color:' + G.dim + '}',
    '#ts-select .list{overflow:auto;display:flex;flex-direction:column;gap:18px}',
    /*
      Scrollbars, for this page and for the window it sits in. The browser's
      own is a white strip against a dark page, which reads as a fault rather
      than as a control. Written without a page in front of them on purpose:
      this page is up at the main menu before any other is loaded, and the K
      panel carries the same rules for the world.
    */
    '::-webkit-scrollbar{width:10px;height:10px}',
    '::-webkit-scrollbar-track{background:rgba(0,0,0,.25)}',
    '::-webkit-scrollbar-thumb{background:rgba(198,170,109,.35);border:2px solid transparent;',
    'background-clip:padding-box;border-radius:6px}',
    '::-webkit-scrollbar-thumb:active{background:rgba(233,209,155,.55);background-clip:padding-box}',
    '::-webkit-scrollbar-corner{background:transparent}',
    // a slot
    '#ts-select .slot{position:relative;flex:none;border:2.5px solid ' + G.line + ';border-radius:' + G.round + 'px;background:linear-gradient(180deg,' + G.panel + ',' + G.panel2 + ');padding:27px 29px 20px;',
    'display:flex;flex-direction:column}',
    '#ts-select .slot.at{background:linear-gradient(180deg,' + G.lit1 + ',' + G.lit2 + ')}',
    '#ts-select .slot.empty{border-style:dashed;align-items:center;justify-content:center;min-height:160px;gap:12px}',
    '#ts-select .slotno{display:flex;align-items:center;height:34px;font-size:22px;font-weight:600;letter-spacing:.115em;text-transform:uppercase;color:' + G.dim + '}',
    '#ts-select .tag{display:inline-block;font-size:19.5px;font-weight:600;line-height:30px;padding:0 13px;border-radius:999px;border:2px solid ' + G.tagline + ';background:' + G.tag + ';color:' + G['tag-ink'] + ';margin-left:12px;letter-spacing:normal;text-transform:none;text-shadow:0 1px 2px rgba(0,0,0,.6)}',
    '#ts-select .tag.blue{border-color:#54708f;background:#263e58;color:#d3e4f8}',
    '#ts-select .tag.bad{border-color:#a5654c;background:#5c2a1c;color:#ffdccb}',
    '#ts-select .tag.ok{border-color:#5f8f58;background:#234a26;color:#d6f2cc}',
    '#ts-select .name{font-family:' + G.head + ';font-size:47.5px;line-height:60px;margin-top:10px;-webkit-text-stroke:.7px ' + G.bright + ';color:' + G.bright + ';padding-right:380px}',
    '#ts-select .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin:8px 0 3px}',
    '#ts-select .stat .k{font-size:22px;line-height:31px;letter-spacing:.035em;text-transform:uppercase;color:' + G.dim + '}',
    '#ts-select .stat .v{font-size:22.5px;font-weight:600;line-height:32.5px;letter-spacing:-.035em;color:' + G.bright + '}',
    '#ts-select .stat .v.dim{color:' + G.dim + '}',
    '#ts-select .make{font-family:' + G.head + ';font-size:33px;color:' + G.acc + '}',
    // the buttons on a slot, and the box that asks for the name
    '#ts-select .acts{position:absolute;right:22px;top:23px;display:flex;gap:11px}',
    '#ts-select .bin{width:58px;height:54px;display:grid;place-items:center;border:2px solid ' + G.binline + ';border-radius:10px;background:' + G.bin + ';color:#fbf6e6}',
    '#ts-select .bin svg{width:28px;height:28px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}',
    '#ts-select .modal{display:none;position:fixed;inset:0;z-index:4;align-items:center;justify-content:center;background:rgba(0,0,0,.6)}',
    '#ts-select .modal.on{display:flex}',
    '#ts-select .sheet{flex:none;width:860px;background:' + G.sheet + ';border:2.5px solid ' + G.line + ';border-radius:12px;padding:30px 33px;display:flex;flex-direction:column;gap:16px;font-size:21px}',
    '#ts-select .q{font-family:' + G.head + ';font-size:32px;color:' + G.bright + '}',
    '#ts-select .kv{display:grid;grid-template-columns:200px 1fr;gap:10px 20px}',
    '#ts-select .kv span:nth-child(odd){color:#d8d2b8}',
    '#ts-select .lbl{font-size:20px;letter-spacing:.07em;text-transform:uppercase;color:' + G.dim + '}',
    '#ts-select .forgetname{height:52px;border:2px solid ' + G.binline + ';border-radius:9px;background:rgba(0,0,0,.4);color:' + G.bright + ';padding:0 15px;font:inherit}',
    '#ts-select .forgetname:focus,#ts-select .btn2:focus{outline:2px solid #e9d19b;outline-offset:1px}',
    '#ts-select .err{min-height:30px;color:#ffc09a}',
    '#ts-select .row{display:flex;gap:13px;justify-content:flex-end}',
    '#ts-select .btn2{display:inline-flex;align-items:center;justify-content:center;min-height:54px;padding:0 21px;border-radius:' + G.round2 + 'px;border:2px solid ' + G.line + ';',
    'background:' + G.btn + ';color:' + G['btn-ink'] + ';font:inherit;font-size:22.5px;font-weight:600;letter-spacing:-.012em;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,.5)}',
    '#ts-select .btn2.main{background:linear-gradient(180deg,' + G.main1 + ',' + G.main + ' 34%,' + G.main2 + ');color:' + G['main-ink'] + ';border-color:' + G.mainline + ';text-shadow:none}',
    '#ts-select .btn2.danger{color:#ffc09a;border-color:#e9a27a}',
    '#ts-select .btn2[aria-disabled="true"]{opacity:.45}',
    // the foot
    '#ts-select .foot{display:flex;align-items:center;gap:16px;border-top:2px solid ' + G.line2 + ';padding-top:20px;margin-top:30px}',
    '#ts-select .status{flex:1;color:#f3ebd0;min-height:1.5em}',
    '#ts-select .status.good{color:#c4ecb8}',
    '#ts-select .status.bad{color:#ffc09a}',
    // The world is full, over the slots, before anybody picks.
    '#ts-select .capacity{display:none;align-items:center;gap:16px;border:2.5px solid #e9a27a;border-radius:' + G.round + 'px;background:rgba(62,30,16,.82);padding:11px 20px;margin-bottom:18px;color:#ffd0b2}',
    '#ts-select .capacity .full{font-family:' + G.head + ';font-size:28px}',
    '#ts-select .capacity .staffed{margin-left:auto;color:#f3ebd0}',
    // The line at the menu while the world is full (#481): the place, big, in
    // place of the slots, which cannot be played until it is their turn.
    '#ts-select .line{display:none;text-align:center;padding:33px 16px;flex-direction:column;gap:20px;align-items:center}',
    '#ts-select.waiting .line{display:flex}',
    '#ts-select .line>:empty{display:none}',
    '#ts-select.waiting .list,#ts-select.waiting .capacity{display:none!important}',
    '#ts-select .line .place{font-family:' + G.head + ';font-size:62px;color:' + G.bright + ';line-height:1.15}',
    '#ts-select .line .eta{font-size:28px;color:' + G.acc + '}',
    '#ts-select .line .why,#ts-select .line .online{font-size:24px;color:' + G.dim + '}',
    '#ts-select .line .away{font-size:24px;color:' + G.acc + '}',
    '#ts-select .line .bar{width:min(690px,100%);height:13px;background:rgba(0,0,0,.45);border-radius:9px;overflow:hidden}',
    '#ts-select .line .bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#e4bd6c,#fdf0bf)}',
    // Join now shows only when it is their turn (Patrick, 29 Sep: nothing to do while waiting,
    // only at their turn, and a minute to do it).
    '#ts-select .line .btns{display:flex;gap:13px;justify-content:center}',
    '#ts-select .line .turn{display:none;min-height:66px;font-size:26px;padding:0 46px}',
    '#ts-select.turn .line .turn{display:inline-flex}',
    '#ts-select.turn .panel{animation:tsTurn 1s ease-in-out 3}',
    '@keyframes tsTurn{50%{box-shadow:0 0 0 5px #e9d19b}}',
    // The server ended the last session (#1157): its sentence, over the slots, until a pick.
    '#ts-select .ended{display:none;font-size:24px;margin-bottom:18px;color:' + G.acc + '}',
    // Show the sealed scroll next time: an inked tick box, quieter than Close the game.
    '#ts-select .backrow{display:flex}',
    '#ts-select .backbox{display:inline-flex;align-items:center;gap:14px;font-size:22.5px;font-weight:600;letter-spacing:-.032em;color:' + G.bright + '}',
    '#ts-select .backbox input{-webkit-appearance:none;appearance:none;flex:none;width:28px;height:28px;margin:0;',
    'border:2.5px solid ' + G.line + ';border-radius:5px;background:rgba(0,0,0,.45)}',
    '#ts-select .backbox input:checked{background:rgba(0,0,0,.45) url("data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 20 20\'><path d=\'M3.5 10.5 C5.5 11.5 7 13.5 8.2 16 C10.5 10.5 13.5 6 17.5 2.5\' fill=\'none\' stroke=\'%23e9d19b\' stroke-width=\'2.6\' stroke-linecap=\'round\' stroke-linejoin=\'round\'/></svg>") center/140% no-repeat}',
    /*
      The scroll in front of the choice, Djinn, 24 September. The painting
      plays with the sealed "To Start" scroll resting on the ledge by the
      warrior; clicking it breaks the seal, the scroll rises and unrolls, and
      clicking Continue brings up the slots. Guarded keys do the same, see introKey.
      The stage below is 16:9 and covers the window the way the loop does
      (object-fit:cover), so the scroll sits on the same spot of the ledge at
      any size. Same rule as the rest of this page: no
      transitions; the only motion is the glow below and the
      keyframes the click starts.
    */
    '#ts-select .intro{position:absolute;inset:0;z-index:1;overflow:hidden}',
    '#ts-select .intro .stage{position:absolute;left:50%;top:50%;width:max(100vw,177.778vh);height:max(56.25vw,100vh);transform:translate(-50%,-50%)}',
    '#ts-select .intro .closed{position:absolute;left:20.625%;top:74.931%;width:17.93%;height:auto}',
    /*
      The glow behind the sealed scroll, Djinn, 25 September: it has to look
      clickable. A soft candle-gold halo centred on the seal breathes brighter
      and dimmer every 2.6 seconds and fades the moment the scroll is opened.
      The one motion here not started by a click, and still no
      transitions: it is an opacity keyframe on a gradient, which the
      compositor runs without repainting the page.
    */
    '#ts-select .intro .halo{position:absolute;left:29.9%;top:79.8%;width:24%;height:22%;transform:translate(-50%,-50%);border-radius:50%;',
    'pointer-events:none;opacity:.35;animation:tsGlow 1.3s ease-in-out infinite alternate;',
    'background:radial-gradient(ellipse closest-side,rgba(255,222,150,.85) 0%,rgba(246,200,112,.55) 38%,rgba(230,170,80,.22) 64%,transparent 100%)}',
    '#ts-select .intro.opening .halo{animation:tsFade .3s ease forwards}',
    '@keyframes tsGlow{from{opacity:.35}to{opacity:1}}',
    '#ts-select .intro .flash{position:absolute;left:29.881%;top:79.632%;width:3%;height:0;padding-bottom:3%;border-radius:50%;opacity:0;',
    'transform:translate(-50%,-50%) scale(0);pointer-events:none;',
    'background:radial-gradient(circle,#fff8e0 0%,rgba(243,211,143,.95) 22%,rgba(158,111,201,.55) 52%,transparent 72%)}',
    // The open scroll, Djinn, 1 October: smaller than the painted
    // THORNSWOOD title and sitting under it, with its lettering scaled to
    // match so it still reads easily.
    '#ts-select .intro .open{position:absolute;left:50%;top:62%;width:34%;opacity:0;transform:translate(-50%,-50%) scale(.04,.12);pointer-events:none}',
    '#ts-select .intro .open img{display:block;width:100%;height:auto}',
    '#ts-select .intro .words{position:absolute;left:17%;right:17%;top:20%;bottom:18%;display:flex;flex-direction:column;',
    'align-items:center;justify-content:center;text-align:center;opacity:0}',
    '#ts-select .intro .words{font-family:"Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif}',
    '#ts-select .intro .said{font-style:italic;font-size:1.28vw;line-height:1.45;color:#2c1e10}',
    /*
      What is written on the open scroll, Djinn, 25 September: it has to read
      as ink on the parchment, not as a page's form. The tick box is a small
      square ruled in the same brown ink with a quill stroke for the tick, and
      Continue is lettered between two ink flourishes instead of sitting in a
      dark button. Still no transitions, as above.
    */
    '#ts-select .intro .skip{margin-top:1.05vw;font-size:.88vw;font-style:italic;color:#3a2714;display:flex;align-items:center;gap:.6vw;',
    'text-shadow:0 1px 0 rgba(255,236,190,.35)}',
    '#ts-select .intro .skip input{-webkit-appearance:none;appearance:none;flex:none;width:.95vw;height:.95vw;margin:0;position:relative;',
    'border:.13vw solid rgba(44,30,16,.78);border-radius:.12vw .22vw .1vw .25vw;background:rgba(255,238,196,.18);',
    'box-shadow:inset 0 0 .25vw rgba(90,60,25,.35),0 1px 0 rgba(255,236,190,.35)}',
    '#ts-select .intro .skip input:checked{background:rgba(255,238,196,.18) url("data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 20 20\'><path d=\'M3.5 10.5 C5.5 11.5 7 13.5 8.2 16 C10.5 10.5 13.5 6 17.5 2.5\' fill=\'none\' stroke=\'%232c1e10\' stroke-width=\'2.4\' stroke-linecap=\'round\' stroke-linejoin=\'round\'/></svg>") center/135% no-repeat}',
    '#ts-select .intro .go{margin-top:1.05vw;padding:.3vw 0;border:0;border-radius:0;min-height:0;background:none;box-shadow:none;font-weight:400;display:flex;align-items:center;gap:.9vw;',
    'font-size:1vw;letter-spacing:.32em;text-transform:uppercase;color:#2c1e10;text-shadow:0 1px 0 rgba(255,236,190,.4)}',
    '#ts-select .intro .go::before,#ts-select .intro .go::after{content:"";width:2.6vw;height:.12vw;',
    'background:linear-gradient(90deg,transparent,rgba(44,30,16,.8))}',
    '#ts-select .intro .go::after{background:linear-gradient(270deg,transparent,rgba(44,30,16,.8))}',
    '#ts-select .intro .closed:focus,#ts-select .intro .go:focus,#ts-select .intro .skipnext:focus{outline:2px solid #c6aa6d;outline-offset:5px}',
    '#ts-select .intro.opening .flash{animation:tsFlash .7s ease-out forwards}',
    '#ts-select .intro.opening .closed{animation:tsFade .5s ease .35s forwards}',
    '#ts-select .intro.opening .open{pointer-events:auto;animation:tsRise 1.1s cubic-bezier(.22,.9,.25,1) .35s forwards}',
    '#ts-select .intro.opening .words{animation:tsShow .9s ease 1.6s forwards}',
    '@keyframes tsFlash{0%{opacity:0;transform:translate(-50%,-50%) scale(0)}12%{opacity:1}100%{opacity:0;transform:translate(-50%,-50%) scale(8)}}',
    '@keyframes tsFade{to{opacity:0}}',
    '@keyframes tsShow{to{opacity:1}}',
    '@keyframes tsRise{0%{opacity:0;left:29.5%;top:81%;transform:translate(-50%,-50%) scale(.04,.12)}30%{opacity:1}',
    '60%{transform:translate(-50%,-50%) scale(.3,1)}100%{opacity:1;left:50%;top:62%;transform:translate(-50%,-50%) scale(1,1)}}'
  ].join('');
  var style = document.createElement('style');
  style.id = 'ts-select-css';
  style.textContent = css;
  document.head.appendChild(style);

  var root = document.createElement('div');
  root.id = 'ts-select';
  root.innerHTML =
    '<div class="bg"></div><div class="shade"></div>' +
    '<div class="intro" style="display:none"><div class="stage">' +
      '<div class="halo"></div><img class="closed" src="thornswood-scroll.webp" alt="To Start" role="button" tabindex="0" aria-label="Open the scroll">' +
      '<div class="flash"></div>' +
      '<div class="open"><img src="thornswood-scroll-open.webp" alt="">' +
        '<div class="words"><div class="said">The seal is broken.<br>Your journey through Thornswood begins.</div>' +
        '<label class="skip"><input type="checkbox" class="skipnext"> Start without the scroll next time</label>' +
        '<div class="btn2 go" role="button" tabindex="0">Continue</div></div></div>' +
    '</div></div>' +
    '<div class="panel">' +
      '<div class="head"><div><div class="eyebrow">Thornswood</div><div class="title">Who are you today?</div></div>' +
      '<div class="count"></div></div>' +
      '<div class="ended"></div>' +
      '<div class="capacity"><span class="full">World full</span><span class="seats"></span><span class="staffed"></span></div>' +
      '<div class="list"></div>' +
      '<div class="line"><div class="ltag"></div><div class="away" style="display:none"></div><div class="place"></div><div class="eta"></div>' +
        '<div class="why"></div><div class="online"></div><div class="bar"><i></i></div>' +
        '<div class="btns"><button class="btn2 main turn" type="button">Join Now</button>' +
        '<button class="btn2 other" type="button">Choose Another Character</button></div></div>' +
      /*
        A way out of this page that is not Task Manager.

        Patrick, 22 September: "add a close game button in the main menu with
        the chacrther selector". It asks a second time before it goes, the way
        Forget does, because this is one click from Play and quitting by
        accident is a loading screen and a walk back to where you were.
      */
      '<div class="foot"><div class="status"></div>' +
      '<div class="quitrow"><button class="btn2 quit" type="button">Close the Game</button></div></div>' +
    '</div>' +
    '<div class="modal forgetbox"><div class="sheet"><div class="q"></div>' +
      '<div class="kv"><span>This List</span><span>Removed</span><span>The Server</span><span>Deleted</span></div>' +
      '<div class="lbl">Type the name</div><input class="forgetname" type="text" autocomplete="off" aria-label="Type the name">' +
      '<div class="err"></div>' +
      '<div class="row"><button class="btn2 keep" type="button">Keep</button><button class="btn2 danger forgetyes" type="button">Forget</button></div></div></div>' +
    '<div class="modal quitbox"><div class="sheet"><div class="q">Close the game?</div><div class="err"></div>' +
      '<div class="row"><button class="btn2 stay" type="button">Back</button><button class="btn2 danger quityes" type="button">Close the Game</button></div></div></div>';
  document.body.appendChild(root);
  var elPanel = root.querySelector('.panel');
  if (window.thornswoodThorns) window.thornswoodThorns.put(elPanel);
  var elBg = root.querySelector('.bg');
  var elList = root.querySelector('.list');

  /*
    The painting. The still goes on as the background at once; the loop is
    laid over it and plays if this browser decodes it, and is taken away
    again if it cannot, so what is behind the panel is the painting either
    way and never a black box. Muted, because the music is its own element.
    Djinn, 1 October: the still stays under the loop on purpose. Skyrim and
    the mods are still loading when the page comes up, so the still is what
    shows until the loop can play. The loop plays at its own speed (not
    sped up), the timing the animation was approved at.
  */
  if (LIST.still) { try { elBg.style.backgroundImage = 'url("' + String(LIST.still) + '")'; } catch (e) { } }
  if (LIST.video) {
    try {
      var vid = document.createElement('video');
      vid.muted = true; vid.loop = true; vid.autoplay = true;
      vid.setAttribute('muted', ''); vid.setAttribute('playsinline', '');
      vid.preload = 'auto';
      vid.onerror = function () { try { vid.remove(); } catch (e) { } tell('painting: the loop would not play here, the still stays'); };
      vid.onplaying = function () { tell('painting: the loop is playing'); };
      vid.src = String(LIST.video);
      elBg.appendChild(vid);
      var vp = vid.play();
      if (vp && typeof vp.catch === 'function') { vp.catch(function () { }); }
    } catch (e) { tell('painting: ' + e); }
  }
  var elCount = root.querySelector('.count');
  var elStatus = root.querySelector('.status');
  function status(words, how) {
    elStatus.textContent = words || '';
    elStatus.className = 'status' + (how ? ' ' + how : '');
  }

  /*
    STILL LOADING UNTIL THE FRONT IS IN (#5140, #10410). The engine shows this
    page as the game starts, with a cursor and clicks of its own, and the
    plugins run 7 seconds and more after that. A pick goes to the front first
    (the seat check below), so one made before the front is in is kept here
    and goes the moment the front has said anything to this page. Escape
    cancels that early pick while the painting is up.
    LIST.front is set when the front itself wrote the list (a page it reloads
    or brings back), which it only does once it is in.
  */
  var LOADING_WORDS = 'The game is still loading.';
  var frontIn = LIST.front === true;
  var early = 0;         // the character picked before the front was in, or 0
  function frontHere() {
    if (frontIn) return;
    frontIn = true;
    if (!sent && elStatus.textContent === LOADING_WORDS) status('');
    tell('the front is in, so the slots can be picked');
    var id = early;
    early = 0;
    var i = id ? slots().findIndex(function (e) { return e.id === id; }) : -1;
    if (i < 0) { if (id) cancelLoading(); previewSelection(); return; }
    at = i;
    play();
  }
  function earlyWords() {
    var name = nameOf(early);
    return (name ? 'Joining as ' + name : 'Making a new character') + ' once the game has loaded.';
  }

  /*
    The scroll, Djinn, 24 September. Up first unless this person ticked
    "Start without the scroll next time" (the launcher passes intro:false
    then, from Data/Platform/thornswood-intro.txt, which the plugin writes).
    It only stands in front of the slots: the painting, the music and the
    pick are exactly as before, and if either picture of the scroll is
    missing the slots come straight up.
  */
  var elIntro = root.querySelector('.intro');
  var elShade = root.querySelector('.shade');
  var introPhase = 0;       // 0 not showing, 1 on the ledge, 2 opened
  var introSay = '';        // 'intro off' or 'intro on', said again with the pick
  function introEnd(why) {
    if (!introPhase) return;
    introPhase = 0;
    var box = root.querySelector('.intro .skipnext');
    /*
      Ticking "Start without the scroll next time" and then walking into the
      slots used to be a one way door for the rest of the start: the way back
      is drawn only when the scroll was already off, so the person who had
      just switched it off had nothing to switch it on with until the next
      start. The same tick box goes up here, unticked, so the scroll can be
      brought back in the same sitting.
    */
    if (box && box.checked) { introSay = 'intro off'; tell(introSay); showBackBox(); }
    elIntro.style.display = 'none';
    elPanel.style.display = '';
    elShade.style.display = '';
    if (why) tell('intro: ' + why);
    fit(); draw();
  }
  function introOpen() {
    if (introPhase !== 1) return;
    introPhase = 2;
    elIntro.className = 'intro opening';
    elIntro.querySelector('.skipnext').focus();
    tell('intro: the scroll was opened');
  }
  /*
    The scroll used to require clicks because keys typed in another window
    reached it. The native foreground guard now protects these keys too.
    Held keys retain their phase and focused control, so an answer arriving
    after mouse navigation cannot turn an opening key into a character pick.
  */
  function introKey(ev) {
    if (!introPhase) return false;
    ev.preventDefault();
    if (ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey) return true;
    if (!keysSaidAt || !keysCount()) {
      strayKey('the keys are going to another window, not the game');
      return true;
    }
    if (ev.key !== 'Enter' && ev.key !== ' ' && ev.key !== 'Tab') return true;
    var key = { key: ev.key === 'Tab' && ev.shiftKey ? 'Shift+Tab' : ev.key,
                introPhase: introPhase, target: document.activeElement };
    if (heldKeys.length || !keysFresh()) { holdKey(key); return true; }
    keyAct(key);
    return true;
  }
  function introAct(key) {
    var seal = elIntro.querySelector('.closed');
    var box = elIntro.querySelector('.skipnext');
    var go = elIntro.querySelector('.go');
    if (introPhase === 1) {
      if (key === 'Enter' || key === ' ') introOpen();
      else if (key === 'Tab' || key === 'Shift+Tab') seal.focus();
    } else if (key === 'Tab' || key === 'Shift+Tab') {
      (document.activeElement === box ? go : box).focus();
    } else if (document.activeElement === box && key === ' ') {
      box.checked = !box.checked;
    } else if (document.activeElement === go && (key === 'Enter' || key === ' ')) {
      go.onclick();
    }
    return true;
  }

  /*
    Bring the scroll back, Djinn, 25 September: the faint hint line that did
    this was easy to miss, and a full button looked more important than
    Close the game. So it is a small inked tick box on a black strip, red
    lettering in the page's own italic, like the tick box on the open scroll.
    Ticked says 'intro on', unticked 'intro off', each time it changes.

    Up when the scroll was off at this start, and up when it was switched off
    on the scroll a moment ago (see introEnd). Never up otherwise: with the
    scroll already coming back next time there is nothing here to ask for.
  */
  var backShown = false;
  function showBackBox() {
    if (backShown) return;
    backShown = true;
    var backRow = el('div', 'backrow');
    var backBox = el('label', 'backbox');
    var backTick = document.createElement('input');
    backTick.type = 'checkbox';
    backBox.appendChild(backTick);
    backBox.appendChild(document.createTextNode('Show the sealed scroll next time'));
    backTick.onchange = function () {
      introSay = backTick.checked ? 'intro on' : 'intro off';
      tell(introSay);
    };
    backRow.appendChild(backBox);
    root.querySelector('.foot').insertBefore(backRow, root.querySelector('.quitrow'));
  }

  if (elIntro && LIST.intro !== false) {
    introPhase = 1;
    elPanel.style.display = 'none';
    elShade.style.display = 'none';
    elIntro.style.display = '';
    var introImgs = elIntro.querySelectorAll('img');
    for (var ii = 0; ii < introImgs.length; ii++) {
      introImgs[ii].onerror = function () { introEnd('a scroll picture is missing, straight to the slots'); };
    }
    elIntro.querySelector('.closed').onclick = introOpen;
    /*
      Continue opens the slots. There is no clock on the choice: the client
      logs in only as the character picked here, however long that takes
      (#7687), so neither the scroll nor the slots tell it anything.
    */
    elIntro.querySelector('.go').onclick = function () {
      introEnd('continue clicked, the choice starts now');
    };
    tell('intro: the scroll is up');
  } else if (LIST.intro === false) {
    showBackBox();
  }

  /*
    Close the game. Asked first, then sent to the front, which calls the
    engine's own quit: nothing in a browser can shut Skyrim.

    Patrick: "close game button in main menu doesnt wokr just says closing
    game forever". The quit was throwing on the other side and the page had
    committed to the word, so a game still here six seconds later says so.
  */
  var elQuit = root.querySelector('.quit');
  var elQuitBox = root.querySelector('.quitbox');
  function askQuit(on) {
    quitting = !!on;
    if (on && early) { cancelLoading(); draw(); }
    elQuitBox.className = 'modal quitbox' + (on ? ' on' : '');
    if (!on) { elQuit.blur(); return; }
    elQuitBox.querySelector('.err').textContent = waiting ? 'Your place in line goes.' : '';
    elQuitBox.querySelector('.stay').focus();
  }
  elQuit.onclick = function () { askQuit(true); };
  elQuitBox.querySelector('.stay').onclick = function () { askQuit(false); };
  elQuitBox.querySelector('.quityes').onclick = function () {
    askQuit(false);
    status('Closing...', 'bad');
    tell('quit');
    setTimeout(function () {
      if (root.className === 'gone') return;
      status('The game did not close.', 'bad');
      tell('quit did not take, the game is still here');
    }, 6000);
  };

  function fit() {
    try {
      // One size for every box in the game, the text size with it (#4474).
      var all = window.thornswoodScale;
      if (!all) return;
      all.fit(elPanel);
      // The two questions over it: by the screen like the menu, and never wider than the window.
      var w = window.innerWidth;
      var s = Math.min(Math.min(w / 1920, window.innerHeight / 1080, 2.4) * all.text(), (w - 48) / 860).toFixed(3);
      elForget.querySelector('.sheet').style.transform = elQuitBox.querySelector('.sheet').style.transform = 'scale(' + s + ')';
    } catch (e) { tell('the page could not be sized: ' + e); }
  }

  function el(tag, cls, text) {
    var d = document.createElement(tag);
    if (cls) d.className = cls;
    if (text !== undefined && text !== null) d.textContent = text;
    return d;
  }
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function when(iso) {
    var d = new Date(String(iso || ''));
    if (isNaN(d.getTime())) return '';
    return d.getDate() + ' ' + SHORT[d.getMonth()] + ', ' + (d.getHours() % 12 || 12) + ':' + two(d.getMinutes()) + (d.getHours() < 12 ? ' AM' : ' PM');
  }
  function hours(c) {
    var s = Number(c.seconds);
    if (!isFinite(s) || s < 0) {
      // An older launcher sends only the text, "1h 20m played".
      return String(c.played || '').replace(/\s*played$/, '');
    }
    if (s < 60) return 'Under a minute';
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    if (h > 0) return h + ' h ' + m + ' min';
    return m + ' min';
  }

  /*
    The slots, fixed by the stored number. Slot n is the character the
    launcher numbered n; every number from 1 to the allowance with nobody in
    it is an empty card offering a new character; a character numbered past
    the allowance is drawn after them, in number order, because a character
    that exists is never hidden over a role change. Nothing is compacted or
    renumbered here.

    Patrick, 20 September: "when I deleted a character the slots moved, I
    want each slot to stay as is and so slot 1 and 3 could have things in
    them and slot 2 says make a new character". This page had switched to
    drawing 1 to n for the characters there are, in slot order, earlier the
    same day, because the stored numbers had climbed past the allowance (1
    empty, 2 empty, 3, 4, 5 on a three slot account) and the page was
    offering a fourth and a fifth. That is closed where the list is kept, on
    the site (site\lib\characters.js, #5938): nextSlot hands out the lowest
    free number and tidySlots moves a character down from above the
    allowance whenever a number under it is free, before this list is
    written. A character with no number, or one
    whose number another already holds, is drawn in the first empty slot
    rather than lost; the launcher has written a number since the day the
    file existed, so that is a hand edited file and nothing more.
  */
  function slots() {
    var held = {};
    var loose = [];
    // Dead for good (#1010): in no slot, drawn last, played on only in the
    // Soul Cairn (#7475), so the slot it held offers a new character.
    var dead = [];
    chars.forEach(function (c) {
      if (c.pk) { dead.push(c); return; }
      var n = Number(c.slot) || 0;
      if (n >= 1 && !held[n]) held[n] = c;
      else loose.push(c);
    });
    var out = [];
    var n;
    for (n = 1; n <= SLOTS; n++) {
      var c = held[n] || loose.shift() || null;
      out.push({ n: n, id: c ? (Number(c.profileId) || 0) : spare, c: c });
    }
    var beyond = [];
    for (var k in held) { if (held.hasOwnProperty(k) && Number(k) > SLOTS) beyond.push(Number(k)); }
    beyond.sort(function (a, b) { return a - b; });
    beyond.forEach(function (m) { out.push({ n: m, id: Number(held[m].profileId) || 0, c: held[m] }); });
    loose.forEach(function (c) { out.push({ n: out.length + 1, id: Number(c.profileId) || 0, c: c }); });
    dead.forEach(function (c) { out.push({ n: 0, id: Number(c.profileId) || 0, c: c }); });
    return out;
  }

  /*
    Forget asks for the name (R9), in a box over the page. The character goes
    from this list at once and the server deletes it.
  */
  var elForget = root.querySelector('.forgetbox');
  var forgetInput = elForget.querySelector('.forgetname');
  var forgetUp = 0;      // the character the box is up for
  function drawForget() {
    var ok = !!asking && forgetMatches(asking);
    elForget.className = 'modal forgetbox' + (asking ? ' on' : '');
    elForget.querySelector('.q').textContent = asking ? 'Forget ' + nameOf(asking) + '?' : '';
    elForget.querySelector('.err').textContent = !ok && forgetText ? 'Name does not match' : '';
    elForget.querySelector('.forgetyes').setAttribute('aria-disabled', ok ? 'false' : 'true');
    if (forgetInput.value !== forgetText) forgetInput.value = forgetText;
    if (asking === forgetUp) return;
    forgetUp = asking;
    if (asking) forgetInput.focus(); else forgetInput.blur();
  }
  function nameOf(id) {
    var c = chars.find(function (one) { return Number(one.profileId) === id; });
    return c ? String(c.name || 'Unnamed character') : '';
  }
  forgetInput.oninput = function () { forgetText = String(forgetInput.value || ''); drawForget(); };
  elForget.querySelector('.forgetyes').onclick = function () {
    if (forgetMatches(asking)) { answered('confirmed by the Forget button'); forget(asking); }
  };
  elForget.querySelector('.keep').onclick = function () { answered('kept, by the Keep button'); asking = 0; draw(); };

  var BIN = '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';

  /*
    ONLY THE BUTTON PLAYS (Patrick, 27 Dec 2026). The whole card used to be
    the click that picks its character, so a press aimed at the bin that
    missed it played the character instead. Now the card picks nobody: its
    first button does, and a click beside a button does nothing.

    A press that starts on the bin and comes up just off it still asks (20
    September). The browser gives that click to the nearest thing that holds
    both ends of the press, the card, and the bin never hears it. The cursor
    in the main menu is drawn by the game, and the browser only hears about
    the pointer when it moves, so such a press is common there. So the bin
    says a press started on it, and the card's click reads only that.
  */
  var binDown = -1;      // the slot whose bin the press started on, or -1
  // Every press starts clean: what the last one began on says nothing about it.
  window.addEventListener('mousedown', function () { binDown = -1; }, true);

  function previewClose() {
    previewProfile = 0;
    root.classList.remove('preview-live');
    try { window.skyrimPlatform.sendMessage('thornswood','preview-close'); } catch (e) { console.warn('Character preview close failed', e); }
  }
  function previewSelection() {
    var e = slots()[at];
    var id = frontIn && !introPhase && !sent && !waiting && e && e.c && e.c.preview && !e.c.pk && !e.c.banned && !e.c.gone ? e.id : 0;
    if (id === previewProfile) return;
    if (!id) { if (previewProfile) previewClose(); return; }
    previewProfile = id; root.classList.remove('preview-live');
    try { window.skyrimPlatform.sendMessage('thornswood','preview',id); } catch (e) { console.warn('Character preview request failed', e); }
  }
  function previewResult(id, state) {
    if (Number(id) !== previewProfile || sent || waiting) return;
    root.classList.toggle('preview-live',state === 'ready');
  }

  /* The button that picks slot i, the only thing on a card a click picks it with. */
  function pickButton(i, words, main) {
    var b = el('div', 'btn2' + (main ? ' main' : ''), words);
    b.onclick = function () {
      if (sent || asking || quitting || root.className === 'joining' || root.className === 'gone') return;
      at = i;
      // Picking a different card need not start a preview and immediately
      // tear it down. Preview stays on the highlighted card until Play.
      play();
    };
    return b;
  }

  function draw() {
    if (asking && early) cancelLoading();
    var into = document.createElement('div');
    var list = slots();
    if (at >= list.length) at = Math.max(0, list.length - 1);
    var taken = list.filter(function (e) { return !!e.c && !e.c.pk; }).length;
    elCount.textContent = taken + ' of ' + SLOTS + ' slots';
    list.forEach(function (e, i) {
      var c = e.c;
      var card = el('div', 'slot' + (i === at ? ' at' : '') + (c ? '' : ' empty') +
                    (c && c.gone ? ' gone' : '') + (c && c.pk ? ' dead' : '') + (c && c.banned ? ' barred' : ''));
      // Dead for good holds no slot (#1010).
      var no = el('div', 'slotno', c && c.pk ? 'No slot' : 'Slot ' + e.n);
      // Slots past the two everybody has come with a Patreon tier.
      if (LIST.tier && e.n > 2) no.appendChild(el('span', 'tag', 'Patreon'));
      if (c && c.pk) { no.appendChild(el('span', 'tag blue', 'Died for good')); no.appendChild(el('span', 'tag', 'Soul Cairn')); }
      else if (c && c.banned) no.appendChild(el('span', 'tag bad', 'Banned by staff'));
      else if (c && c.gone) no.appendChild(el('span', 'tag', 'Not on the server'));
      card.appendChild(no);
      if (c) {
        card.appendChild(el('div', 'name', c.name || 'Unnamed character'));
        /*
          A character the server has no longer (#955) has no stats: its world
          started over, or it could not be loaded, and the slot makes a new
          one. One staff killed for good (#1010) is played on in the Soul
          Cairn and nowhere else (#7475). A banned one cannot be played.
        */
        if (!c.gone) {
          var stats = el('div', 'stats');
          [['Last location', c.where, 'Not seen yet'], ['Hours played', hours(c), 'None yet'],
           ['Last played', when(c.lastPlayed), 'Never'], ['Profession \u00b7 Class', c.trade, 'None yet']].forEach(function (one) {
            var s = el('div', 'stat');
            s.appendChild(el('div', 'k', one[0]));
            s.appendChild(el('div', 'v' + (one[1] ? '' : ' dim'), one[1] || one[2]));
            stats.appendChild(s);
          });
          card.appendChild(stats);
        }
        var acts = el('div', 'acts');
        acts.appendChild(pickButton(i, c.pk ? 'Play in the Soul Cairn' : c.banned ? 'Why?' : c.gone ? 'Make New in This Slot' : 'Play', !c.banned));
        var bin = el('div', 'bin');
        bin.title = 'Forget this character';
        bin.innerHTML = BIN;
        bin.onmousedown = function () { binDown = i; };
        bin.onclick = function (ev) { if (ev.stopPropagation) ev.stopPropagation(); binDown = -1; ask(i, e.id, 'the bin'); };
        acts.appendChild(bin);
        card.appendChild(acts);
      } else if (e.id) {
        card.appendChild(pickButton(i, 'Make a New Character', true));
      } else {
        card.appendChild(el('div', 'make', 'Make a New Character'));
        card.appendChild(el('div', 'v', 'Press Play in the launcher again.'));
      }
      // Never the choice: only a press that started on the bin (binDown above).
      card.onclick = function () {
        var was = binDown;
        binDown = -1;
        if (was >= 0) ask(was, null, 'the bin, the click landing on the card');
      };
      card.setAttribute('data-row-key', 'slot-' + e.n + '-' + e.id);
      into.appendChild(card);
    });
    if (window.thornswoodDialog && window.thornswoodDialog.patch) {
      window.thornswoodDialog.patch(elList, into, 'slots');
    } else {
      elList.textContent = '';
      while (into.firstChild) elList.appendChild(into.firstChild);
    }
    if (!sent) { if (early) status(earlyWords(), 'good'); else status(frontIn ? '' : LOADING_WORDS); }
    drawForget();
    previewSelection();
  }

  /* Ask for the name before forgetting a slot's character, by index, and by id when it is known. */
  function ask(i, id, how) {
    var list = slots();
    if (i < 0 || i >= list.length) return;
    var e = list[i];
    if (!e || !e.c) return;
    at = i;
    asking = id === null || id === undefined ? Number(e.c.profileId) || 0 : id;
    forgetText = '';
    askedHow(how);
    draw();
  }

  /*
    HOW A FORGET WAS ASKED AND ANSWERED (#7099). A main session's front log
    had "forgetting character" and, two seconds later, a pick of a new one,
    and nothing said which key or click put the confirm box up or which
    answered it. Enter plays the lit slot and also answers the strip, so a
    Delete or a bin press nobody meant, and an Enter meant for playing, is
    one way it could go; a deliberate forget is another. These two lines go
    to the front log ("choice page: asked to forget, by ..." and "choice
    page: the ask to forget was ...") with the time between them, so the
    next one says which. Neither starts "forget ", which is the forget itself.
  */
  function askedHow(how) {
    askedAt = Date.now();
    tell('asked to forget, by ' + how);
  }
  function answered(how) {
    tell('the ask to forget was ' + how + ', ' + (askedAt ? (Date.now() - askedAt) + ' ms after it was asked' : 'with no ask seen'));
    askedAt = 0;
  }

  function forget(id) {
    if (!forgetMatches(id)) return;
    var confirmation = nameOf(id);
    asking = 0;
    forgetText = '';
    chars = chars.filter(function (c) { return Number(c.profileId) !== id; });
    if (last === id) last = 0;
    tell('forget ' + JSON.stringify({ id: id, name: confirmation, at: Date.now() }));
    draw();
  }

  function forgetMatches(id) {
    var name = nameOf(id);
    return !!name && forgetText.trim() === name.trim();
  }

  /*
    The pick goes to skymp5-client, and again every two seconds until the
    plugin says it heard. This page can be up long before any plugin runs
    (SkyrimPlatform loads the page at start and its plugins fifteen seconds
    later), so a pick made in that gap would otherwise be lost. The client
    ignores the repeats once it has one.

    BUT FIRST THE FRONT ASKS WHETHER THERE IS A SEAT (#481). Patrick, 29 Sep:
    a full world lets people into the menu, where "they sit there until a
    slot is free and it's their turn to join". So the pick goes to the front
    as 'select:want <id>' until it answers: go() when a seat is free, and the
    pick goes to the client as it always did; or line() when the world is
    full, and this page shows the place in line the game server gives it
    over the chat's relay, and goes by itself when the server says it is
    their turn. The order is the server's: nothing here can move a place.
  */
  var acked = false;
  var picked = 0;
  var cleared = false;   // the front or the server said go: the pick goes to the client
  var waiting = false;   // waiting in line at the menu
  var joinWords = '';
  var retry = 0;
  var earlyTimer = 0;
  function stopEarlyTimer() {
    if (earlyTimer) clearTimeout(earlyTimer);
    earlyTimer = 0;
  }
  function showLoading() {
    var screen = window.thornswoodLoadscreen;
    if (!screen || !screen.begin) return;
    screen.begin();
    root.className = 'joining';
    if (vid && vid.pause) vid.pause();
  }
  function cancelLoading(resume) {
    early = 0;
    stopEarlyTimer();
    if (root.className === 'joining') root.className = '';
    var screen = window.thornswoodLoadscreen;
    if (screen) screen.cancel();
    if (resume !== false && vid && vid.paused) {
      var restart = vid.play();
      if (restart && restart.catch) restart.catch(function () { });
    }
  }
  function stopRetry() {
    if (retry) clearInterval(retry);
    retry = 0;
  }
  function requestPick() {
    stopRetry();
    sendPick();
    if (!acked && !waiting) retry = setInterval(sendPick, 2000);
  }
  function sendPick() {
    if (!picked || acked || waiting || root.className === 'gone') return;
    if (introSay) tell(introSay);
    if (!cleared) { tell('want ' + picked); return; }
    try { window.skyrimPlatform.sendMessage('thornswood', 'select', picked); } catch (err) { }
  }

  /* 1st, 2nd, 3rd, 4th, 11th, 21st. */
  function ordinal(n) {
    var h = n % 100;
    if (h >= 11 && h <= 13) return n + 'th';
    var t = n % 10;
    return n + (t === 1 ? 'st' : t === 2 ? 'nd' : t === 3 ? 'rd' : 'th');
  }
  var elPlace = root.querySelector('.line .place');
  var elCapacity = root.querySelector('.capacity');
  var elOnline = root.querySelector('.line .online');
  var elBar = root.querySelector('.line .bar i');
  var elTag = root.querySelector('.line .ltag');
  var elEta = root.querySelector('.line .eta');
  var etaUntil = 0, etaClock = 0;
  function capacity(info) {
    if (!elCapacity || !info || !Number(info.cap || info.publicCap || info.max)) return;
    var publicCap = Number(info.cap || info.publicCap || info.max);
    var staff = Number(info.staffNow) || 0, staffMax = Number(info.staffCap) || 0;
    var publicNow = Math.max(0, (Number(info.now) || 0) - staff);
    var full = info.full === true || publicNow >= publicCap;
    var online = publicNow + ' of ' + publicCap + ' online';
    var staffed = staffMax ? 'Staff seats ' + staff + ' of ' + staffMax : '';
    elCapacity.querySelector('.seats').textContent = online;
    elCapacity.querySelector('.staffed').textContent = staffed;
    elCapacity.style.display = full ? 'flex' : 'none';
    elOnline.textContent = online + (staffed ? ' \u00b7 ' + staffed : '');
  }
  function setEta(seconds) {
    if (!elEta) return;
    if (etaClock) { clearInterval(etaClock); etaClock = 0; }
    etaUntil = Number(seconds) > 0 ? Date.now() + Number(seconds) * 1000 : 0;
    function tick() {
      var left = Math.ceil((etaUntil - Date.now()) / 1000);
      elEta.textContent = left > 0 ? 'About ' + Math.floor(left / 60) + ' min ' + two(left % 60) + ' s until your turn' : '';
    }
    tick();
    if (etaUntil) etaClock = setInterval(tick, 1000);
  }
  function clearEta() {
    if (etaClock) { clearInterval(etaClock); etaClock = 0; }
    if (elEta) elEta.textContent = '';
  }
  var elWhy = root.querySelector('.line .why');
  var elTitle = root.querySelector('.title');
  var elTurn = root.querySelector('.line .turn');
  var turnUntil = 0, turnTimer = 0;
  var turnPassed = false;  // the minute ran out, and the new place is not in yet
  function turnOff() {
    turnUntil = 0;
    if (turnTimer) { clearInterval(turnTimer); turnTimer = 0; }
    if (waiting) root.className = 'waiting';
  }
  /*
    The chime at their turn. The page's own short sound, as the away question
    makes one (thornswood-afk.js), so nothing keeps playing.
  */
  function chime() {
    var Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    function failed(e) { tell('the chime did not sound: ' + (e && e.message || e)); }
    try {
      var sound = new Audio(), note = sound.createOscillator(), loud = sound.createGain(), t = sound.currentTime;
      note.type = 'sine';
      note.frequency.setValueAtTime(784, t);
      note.frequency.setValueAtTime(1046.5, t + 0.15);
      loud.gain.setValueAtTime(0.0001, t);
      loud.gain.exponentialRampToValueAtTime(0.13, t + 0.025);
      loud.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      note.connect(loud);
      loud.connect(sound.destination);
      note.onended = function () { sound.close().catch(failed); };
      note.start(t);
      note.stop(t + 0.46);
      if (sound.state === 'suspended') sound.resume().catch(failed);
    } catch (e) { failed(e); }
  }
  function passTurn() {
    if (turnPassed) return;
    turnOff();
    elPlace.textContent = 'Your turn passed';
    elWhy.textContent = 'Back at the end';
    turnPassed = true;
    tell('line: turn passed');
  }
  /* Their turn: Join now, with the seconds the server holds the seat. */
  function turn(secs) {
    clearEta();
    var now = Date.now();
    // A fresh grant can arrive before a busy page ticks the old one away.
    if (turnUntil && now >= turnUntil) passTurn();
    // Older servers omitted secs. Zero is an expired hold, including when
    // the menu asks again just before the server releases it (#11190).
    if (turnPassed && secs === undefined) return;
    var seconds = secs === undefined ? 60 : Number(secs);
    if (!(seconds > 0) || !isFinite(seconds)) { passTurn(); return; }
    var until = now + seconds * 1000;
    var first = !turnUntil;
    if (!turnUntil || until < turnUntil) turnUntil = until;   // the server's clock wins
    turnPassed = false;
    root.className = 'waiting turn';
    if (first) tell('line: our turn');
    // The one thing to do now has the keyboard, so Enter joins (#4475).
    if (first && elTurn) { elTurn.focus(); chime(); }
    elPlace.textContent = 'It is your turn';
    elBar.style.width = '100%';
    function tick() {
      var left = Math.ceil((turnUntil - Date.now()) / 1000);
      if (left <= 0) { passTurn(); return; }
      elWhy.textContent = 'Seat held ' + left + ' s';
    }
    tick();
    if (turnUntil && !turnTimer) turnTimer = setInterval(tick, 1000);
  }
  if (elTurn) elTurn.addEventListener('click', function () {
    if (!turnUntil) return;
    if (Date.now() >= turnUntil) { passTurn(); return; }
    turnOff();
    tell('line: joined on our turn');
    go();
  });
  /* What the line says, from the front (finding, launcher) or the server (place, pass). */
  function lineSays(what) {
    frontHere();
    if (acked || cleared || root.className === 'gone') return;
    what = what || {};
    capacity(what);
    if (!waiting) {
      stopRetry();
      cancelLoading();
      waiting = true;
      sent = true;
      root.className = 'waiting';
      if (elTitle) elTitle.textContent = away ? 'You were away' : 'The world is full';
      status(picked || Number(what.id) > 0 ? 'Waiting as ' + (nameOf(picked || Number(what.id)) || 'a new character') : '');
      tell('line shown');
    }
    if (Number(what.id) > 0 && !picked) picked = Number(what.id);
    if (Number(what.place) > 0) {
      // The seat's minute ran out on the server: this place is the one at the end.
      var passed = turnPassed || !!turnUntil;
      turnPassed = false;
      if (turnUntil) turnOff();   // back in line: the turn is over
      // Place against how many are waiting, both from the server, redrawn
      // each time either moves (Patrick, 29 Sep: the place against the
      // number in line, updated live).
      var of = Math.max(Number(what.of) || 0, Number(what.place));
      var tag = what.pri ? 'Priority line' + (LIST.tier ? ' \u00b7 ' + LIST.tier : '') : '';
      elTag.className = 'ltag' + (tag ? ' tag ok' : '');
      elTag.textContent = tag;
      elBar.style.width = Math.round((of - Number(what.place) + 1) / of * 100) + '%';
      if (passed) {
        clearEta();
        elPlace.textContent = 'Your turn passed';
        elWhy.textContent = 'Back at the end \u00b7 ' + ordinal(Number(what.place)) + ' of ' + of;
        return;
      }
      elPlace.textContent = 'You are ' + ordinal(Number(what.place)) + ' of ' + of + ' in line';
      if (Number(what.place) === 1) { clearEta(); elEta.textContent = 'Next'; } else setEta(what.eta);
      elWhy.textContent = (Number(what.place) - 1) + ' ahead \u00b7 ' + (of - Number(what.place)) + ' behind';
    } else if (what.pass) {
      elPlace.textContent = 'Waiting for your place in line';
      elWhy.textContent = 'Waiting for the launcher';
    } else if (what.phase === 'launcher') {
      elPlace.textContent = 'Waiting for your place in line';
      elWhy.textContent = 'Waiting for the launcher';
    } else if (!elPlace.textContent) {
      elPlace.textContent = 'Finding your place in line';
    }
  }
  /* The server's word, over the relay: a place, or that it is their turn. */
  function onRelay(msg) {
    if (!msg || msg.t !== 'line' || !waiting || cleared) return;
    if (msg.go) { turn(msg.secs); return; }
    lineSays(msg);
  }
  /*
    BACK FROM BEING AWAY (#1142). Patrick, 29 Sep: somebody who does not
    answer "Are you still here?" is taken "to the main menu where they can
    rechoose their character and they automatically rejoin the queue with the
    same 1 minute to join rule". The front brings this page back with
    LIST.away, the character they were, and the server has already put them
    at the end of the line. So the page opens in that place, with the same
    Join now on their turn, and Choose another character shows the slots:
    the place is kept while they choose, and the one they pick takes it over
    (the front hands it on).
  */
  var away = (LIST.away && Number(LIST.away.id) > 0) ? LIST.away : null;
  /*
    ENDED BY THE SERVER (#1157). A refusal, a ban or a staff /kick: the front took the game out of the world before the
    kick, so the client did not connect again by itself, and LIST.ended is the
    sentence the server said. It stays over the slots until a character is
    picked, which is the only thing that connects again.
  */
  var ended = (typeof LIST.ended === 'string' && LIST.ended) ? LIST.ended : '';
  var elEnded = root.querySelector('.ended');
  var AWAY_WORDS = 'Nothing from you for 15 minutes';
  var elAway = root.querySelector('.line .away');
  var elOther = root.querySelector('.line .other');
  function chooseOther() {
    if (!waiting || cleared) return;
    turnOff();
    waiting = false;
    sent = false;
    picked = 0;
    root.className = '';
    if (elTitle) elTitle.textContent = 'Who are you today?';
    draw();
    status('Place in line kept. Pick the character to wait with.');
    tell('line: choosing another character');
  }
  if (elOther) elOther.addEventListener('click', chooseOther);

  var relayWatch = setInterval(function () {
    if (acked) { clearInterval(relayWatch); return; }
    if (!waiting) return;
    if (window.thornswoodNet && window.thornswoodNet.on) {
      window.thornswoodNet.on(onRelay);
      clearInterval(relayWatch);
    }
  }, 500);
  /* A seat: the pick goes to the client, and the world loads. */
  function go() {
    frontHere();
    if (cleared || !picked || acked || root.className === 'gone') return;
    cleared = true;
    if (waiting) {
      waiting = false;
      root.className = '';
      if (elTitle) elTitle.textContent = 'Who are you today?';
      joinWords = 'A seat is free. ' + (joinWords || 'Joining. The world is loading.');
    }
    status(joinWords || 'Joining. The world is loading.', 'good');
    showLoading();
    requestPick();
  }
  function play() {
    if (sent || asking || quitting || root.className === 'gone') return;
    var list = slots();
    var e = list[at];
    if (!e || !Number.isSafeInteger(e.id) || e.id <= 0) return;
    // Never a character staff banned by itself (#1010). One killed for good
    // goes to the Soul Cairn (#7475).
    if (e.c && e.c.banned) {
      cancelLoading();
      status('Banned by staff. Ask staff in the Discord.', 'bad');
      return;
    }
    // Before the front is in the pick is kept, and frontHere sends it (#10410).
    if (!frontIn) {
      early = e.id;
      status(earlyWords(), 'good');
      showLoading();
      stopEarlyTimer();
      earlyTimer = setTimeout(function () {
        if (!early || frontIn || acked) return;
        cancelLoading();
        draw();
        status('The game is still starting. Choose a character to try again.', 'bad');
      }, 90000);
      tell('picked before the front was in, kept until it is');
      return;
    }
    stopEarlyTimer();
    sent = true;
    showLoading();
    previewClose();
    picked = e.id;
    if (elEnded) elEnded.style.display = 'none';
    joinWords = e.c && e.c.pk ? 'Joining the Soul Cairn.'
      : e.c && !e.c.gone ? 'Joining as ' + (e.c.name || 'your character') + '. The world is loading.' : 'Making a new character. The world is loading.';
    status('Checking for a seat.');
    requestPick();
    tell('picked');
  }
  function onAcked() {
    if (acked) return;
    acked = true;
    stopEarlyTimer();
    stopRetry();
    clearInterval(relayWatch);
    turnOff();
    clearEta();
    root.className = 'gone';
    if (window.thornswoodLoadscreen) window.thornswoodLoadscreen.accepted();
  }

  /*
    THE KEYBOARD ONLY COUNTS WHILE THE GAME IS THE WINDOW WINDOWS IS TYPING
    INTO.

    The sealed scroll was made click only on 25 September because it opened
    at 16:23:50 with nobody at the game: four key presses typed into another
    program reached it (thornswood-input.log for that window, fg another
    window, keys 4). The slots behind it were left exactly as they were, and
    they answer Enter by playing the lit one, so the same stray keys still
    took somebody past the start screen and into the world as whoever was lit.
    That half was written down as not fixed at the time and is fixed here.

    A page cannot see which window has the keyboard. The front can:
    sp.win32.foregroundWindow is what the pulse already asks every five
    seconds in the world, and the choice block asks it once a second while
    this page is up and calls keys(true) or keys(false) below. Until it has
    said, and while it says the game is behind something else, every key here
    is swallowed. Nothing on this page needs one: a click plays a character, a
    click opens the scroll, a click presses Continue.

    A client too old to have win32, or a game with no front plugin, never
    calls keys at all. Then the keys work from the first mouse move on this
    page, which is the game handing the browser the mouse and so is somebody
    at the game, and is what they did before this.
  */
  var keysHere = false;
  var keysSaidAt = 0;
  var strayAt = 0;
  function keysCount() {
    if (!keysSaidAt) return moved;
    return keysHere && (Date.now() - keysSaidAt) < 5000;
  }

  /*
    DECIDED AT THE KEY, NOT ON THE LAST ANSWER (#591).

    The once a second answer above is up to a second old when a key lands,
    and somebody who alt tabs to Discord and types hi and Enter inside that
    second had the Enter count as the game's: the lit character played. So a
    key that comes with no answer from the last 150 ms is held, the front is
    asked again at once ('select:keycheck <n>'), and the key is acted on only
    if the answer to that ask, carrying the same n, says the game has the
    keyboard. Another window, or no answer inside a second, and it is dropped.
    Keys that come in a burst share one ask, so arrows held down still move.
  */
  var KEY_FRESH_MS = 150;
  var KEY_ASK_MS = 1000;
  var heldKeys = [];
  var heldAsk = 0;
  var heldTimer = 0;
  function keysFresh() {
    return keysHere && (Date.now() - keysSaidAt) < KEY_FRESH_MS;
  }
  function holdKey(key) {
    if (heldKeys.length < 20) heldKeys.push(key);
    if (heldTimer) return;
    heldAsk++;
    tell('keycheck ' + heldAsk);
    heldTimer = setTimeout(function () {
      heldTimer = 0;
      if (!heldKeys.length) return;
      heldKeys = [];
      strayKey('nothing said in time which window has the keyboard');
    }, KEY_ASK_MS);
  }
  function keysSay(on, ask) {
    frontHere();
    keysHere = !!on;
    keysSaidAt = Date.now();
    if (!heldKeys.length) return;
    if (!keysHere) {
      heldKeys = [];
      if (heldTimer) { clearTimeout(heldTimer); heldTimer = 0; }
      strayKey('the keys are going to another window, not the game');
      return;
    }
    // A yes counts for held keys only when it answers this ask; a once a
    // second answer read before the key was pressed does not.
    if (ask !== heldAsk) return;
    if (heldTimer) { clearTimeout(heldTimer); heldTimer = 0; }
    var keys = heldKeys;
    heldKeys = [];
    for (var i = 0; i < keys.length; i++) keyAct(keys[i]);
  }
  /* One line in the front log, and not one every keystroke. */
  function strayKey(why) {
    var now = Date.now();
    if (strayAt && now - strayAt < 10000) return;
    strayAt = now;
    tell('a key was ignored: ' + why);
  }

  function onKey(ev) {
    if (root.className === 'gone') return;
    if (root.className === 'joining') {
      ev.preventDefault();
      if (ev.key === 'Escape' && early && keysCount()) { cancelLoading(); draw(); }
      return;
    }
    if (introKey(ev)) return;
    // Enter held through Continue must not turn into a character pick.
    if (ev.key === 'Enter' && ev.repeat) { ev.preventDefault(); return; }
    if (!keysCount()) {
      ev.preventDefault();
      strayKey('the keys are going to another window, not the game');
      return;
    }
    if (asking && document.activeElement === forgetInput && ev.key !== 'Enter' && ev.key !== 'Escape') return;
    if (keysSaidAt && (heldKeys.length || !keysFresh())) {
      if (keyActs(ev.key)) ev.preventDefault();
      holdKey(ev.key);
      return;
    }
    if (keyAct(ev.key)) ev.preventDefault();
  }
  /*
    IN LINE, THE KEYS ARE THE BUTTONS' (#4475). The slots are hidden while
    somebody waits, so Enter and Space go to the button that has focus, Join
    now or Choose another character, the way a click does. Enter used to be
    taken for playing the hidden lit slot, which does nothing once a pick is
    in, so neither button could be pressed from the keyboard. They still
    pass the window check above like every other key here.
  */
  function lineButton() {
    var b = document.activeElement;
    return b && b.tagName === 'BUTTON' && root.contains(b) && (waiting || quitting || b === elQuit) ? b : null;
  }
  /* Whether this page has anything bound to the key at all. */
  function keyActs(key) {
    if (quitting && key === 'Escape') return true;
    if ((key === 'Enter' || key === ' ') && lineButton()) return true;
    if (waiting || quitting) return false;
    if (asking) return key === 'Escape' || key === 'Enter';
    return key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' ||
           key === 'Delete' || /^[1-9]$/.test(key);
  }
  /* What a key does once it counts. True when it was used. */
  function keyAct(key) {
    if (root.className === 'gone' || root.className === 'joining') return false;
    if (typeof key !== 'string') {
      if (!key || key.introPhase !== introPhase || key.target !== document.activeElement) return false;
      key = key.key;
    }
    if (introPhase) return introAct(key);
    if (quitting && key === 'Escape') { askQuit(false); return true; }
    var press = (key === 'Enter' || key === ' ') && !asking && lineButton();
    if (press) { press.click(); return true; }
    if (waiting || quitting) return false;
    var list = slots();
    var n = list.length;
    if (asking) {
      if (key === 'Escape') { answered('kept, by Escape'); asking = 0; draw(); return true; }
      if (key === 'Enter') { if (forgetMatches(asking)) { answered('confirmed by Enter'); forget(asking); } return true; }
      return false;
    }
    if (key === 'ArrowDown') { at = n ? (at + 1) % n : 0; draw(); return true; }
    if (key === 'ArrowUp') { at = n ? (at + n - 1) % n : 0; draw(); return true; }
    if (key === 'Enter') { play(); return true; }
    if (key === 'Delete') {
      var e = list[at];
      if (e && e.c) { asking = e.id; forgetText = ''; askedHow('the Delete key'); draw(); }
      return true;
    }
    if (/^[1-9]$/.test(key)) {
      var k = Number(key) - 1;
      if (k < n) { at = k; draw(); return true; }
    }
    return false;
  }
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', fit);

  // ----------------------------------------------------------------- music --
  var audio = null;
  function retryMusic() {
    removeMusicRetry();
    if (!audio) return;
    try {
      var retry = audio.play();
      if (retry && retry.catch) retry.catch(function () { tell('music retry failed'); });
    } catch (e) { tell('music retry failed'); }
  }
  function removeMusicRetry() {
    window.removeEventListener('keydown', retryMusic, true);
    window.removeEventListener('mousedown', retryMusic, true);
  }
  if (LIST.music) {
    try {
      audio = document.createElement('audio');
      audio.src = String(LIST.music);
      audio.loop = true;
      audio.volume = 0.55;
      audio.preload = 'auto';
      document.body.appendChild(audio);
      var p = audio.play();
      if (p && typeof p.then === 'function') {
        p.then(function () { tell('music playing'); },
               function (err) {
                 tell('music refused: ' + (err && err.message ? err.message : err) + ', trying on the first key or click');
                 if (!audio) return;
                 window.addEventListener('keydown', retryMusic, true);
                 window.addEventListener('mousedown', retryMusic, true);
               });
      }
    } catch (e) { tell('music failed: ' + e); }
  }

  // -------------------------------------------------------------- witness --
  function seen() {
    var out = [];
    try { out.push('vis=' + document.visibilityState); } catch (e) { }
    try {
      var cs = window.getComputedStyle(elPanel);
      out.push('panel=' + cs.display + '/' + cs.opacity + '/' + cs.visibility + (elPanel.isConnected ? '' : '/detached'));
      var r = elPanel.getBoundingClientRect();
      var top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      out.push('top=' + (top ? (top.tagName.toLowerCase() + (top.id ? '#' + top.id : '') + (top.className && typeof top.className === 'string' ? '.' + top.className.replace(/\s+/g, '.') : '')) : 'nothing'));
    } catch (e) { out.push('err=' + e); }
    out.push('size=' + window.innerWidth + 'x' + window.innerHeight + ' scale=' + (elPanel.getBoundingClientRect().width / (elPanel.offsetWidth || 1)).toFixed(2));
    return out.join(' ');
  }
  var moved = false;
  window.addEventListener('mousemove', function (ev) {
    if (moved) return;
    moved = true;
    tell('mouse first moved at ' + ev.clientX + ',' + ev.clientY + ' ' + seen());
  }, true);
  // Every two seconds while the choice is up. The plugin reloads the page
  // after six seconds without one, which is how a page that dies under the
  // mouse comes back instead of leaving a blank menu.
  var beat = setInterval(function () {
    // Until the pick is taken, not until it is made: a person waiting in line
    // at the menu (#481) sits on this page for as long as the line takes.
    if (acked || root.className === 'gone') { clearInterval(beat); return; }
    tell('alive ' + seen());
  }, 2000);

  window.thornswoodSelect = {
    /*
      UP UNTIL IT IS GONE, FOR THE BRIDGE (#9558). thornswood-bridge.js
      refuses every keypress in the page (preventDefault on the document's
      capture) unless somebody is typing in the chat or a thornswood global
      on window says its isOpen. This page said nothing, so the box that asks
      for the character's name before a delete (#9348) took the click and
      the focus and never a letter: Chromium drops the character of a
      keypress whose default is prevented. The page's own keys never needed
      this, because they are taken on the window's capture, before the
      bridge's stop on the document.
    */
    isOpen: function () { return root.className !== 'gone'; },
    isJoining: function () { return !!(early || (sent && !waiting && !acked)); },
    hasSeat: function () { return cleared; },
    play: play,
    previewState: previewResult,
    acked: onAcked,
    // The front, once a second while this page is up: whether the game is the
    // window Windows is sending the keys to. See keysCount above.
    // And at once with the same n when the page asks 'select:keycheck <n>'.
    keys: keysSay,
    close: function () {
      acked = true;
      waiting = false;
      stopRetry();
      clearInterval(relayWatch);
      turnOff();
      clearEta();
      cancelLoading(false);
      if (vid && vid.pause) vid.pause();
      window.thornswoodSelect.stopMusic();
      previewClose();
      root.className = 'gone';
    },
    stopMusic: function () {
      if (!audio) return;
      removeMusicRetry();
      try { audio.pause(); audio.removeAttribute('src'); audio.remove(); } catch (e) { tell('music stop failed'); }
      audio = null;
    },
    // The front's answer to 'select:want' (#481): a seat, or wait in line.
    go: go,
    capacity: capacity,
    line: lineSays
  };
  fit();
  draw();
  // The server ended the last session (#1157): what it said, over the slots.
  if (ended && elEnded) {
    elEnded.textContent = ended;
    elEnded.style.display = 'block';
    tell('ended: back at the choice after the server ended the session');
  }
  // Back from being away: straight into the place the server keeps (see chooseOther).
  if (away) {
    picked = Number(away.id);
    if (elAway) { elAway.textContent = AWAY_WORDS; elAway.style.display = 'block'; }
    lineSays({ id: picked });
    tell('away: back at the choice in the place kept for profile ' + picked);
  }
  // When the page itself started, so the front log shows how long it sat
  // drawn but hidden before the plugins ran and showed the browser.
  var startedAt = '';
  try { startedAt = ' page started ' + new Date(performance.timeOrigin).toTimeString().slice(0, 8) + '.' + String(Math.floor(performance.timeOrigin % 1000)).padStart(3, '0'); } catch (e) { }
  tell('ready ' + slots().length + ' slots ' + seen() + startedAt);
})();
