'use strict';
/*
  The notice board, opened by clicking it while you are standing at it.

  THE CONTRACT with thornswood-front.js, the same shape the party panel uses:

    window.thornswoodBoard = { open, close, toggle, isOpen, setData }
    page -> plugin  'board:ready' | 'board:opened' | 'board:closed'
                    'board:near x y z here'

  Everything this panel DOES it does by sending the ordinary lines, through
  window.thornswoodNet.say. There is no second protocol. The labels are
  words. The lines are how the panel talks to the server, and nobody is told
  to type one (Patrick, 4 Oct: no chat commands for anything people do).
  Make a post sends /board-post-v1 (#4771); Take, Take down, Put it back
  and Pay the reward send /take, /board-unpin-v1, /dropjob and /job done (#1627,
  #2554). Letters and new hauls use /board-submit-v1 with a private result
  saved alongside the post; Confirm still sends /haul (#1393, #4412, #6869).

  setData never opens the panel. E on the board does: the server answers it
  (#2516) on thornswoodBoardOpen, which calls open(). A later setData redraws
  what is already open, and the plugin closes it once you walk away.

  A POST HAS A TITLE AND A BODY (#2554). Patrick, 15 Oct: a Make a post
  button, apart from the list and pinned to the bottom of the board, so the
  posts above it scroll freely. It asks for a title, the body, and Job or
  Notice, and a job also asks for its reward. The list shows each post's
  title, Job or Notice, a job's reward, who posted it and when; Read opens
  it, which shows its body and, on a job, Take.
*/
(function () {
  if (window.thornswoodBoard) { return; }

  var ID = 'ts-board';
  var TITLE_CHARS = 60;
  var BODY_CHARS = 600;
  var data = null;
  var shown = false;
  var root = null;
  var takedownArm = null, takedownTimer = 0, takedownHeld = '';
  var boardFieldError = null;
  var submissionDrafts = {
    letter: { revision: 0, values: { to: '', letter: '' } },
    haul: { revision: 0, values: { pay: '', dest: '', haul: '' } },
    parcel: { revision: 0, values: { 'p-to': '', 'p-item': '', 'p-count': '', 'p-letter': '', 'p-pay': '' } }
  };
  var submissions = [], submissionOwner = null, submissionHold = null, submissionContext = 0;
  var submissionSaid = '', olderUnconfirmed = false;

  /*
    WHAT MAKE A POST KEEPS. The draft is kept here as it is typed, so a
    redraw, a walk away or Back loses nothing. The form is drawn once when
    it opens and left alone after that: a push from the server while
    somebody is typing would otherwise rebuild the box under the cursor.
    `pending` is the title just sent and the newest number on the wall at
    that moment; the post is up once a post of yours with that title and a
    higher number is on the wall, and then the form closes. A refusal is
    answered in the chat and the draft stays to be fixed.
  */
  var composing = false;
  var formDrawn = false;
  var draft = { kind: 'notice', title: '', body: '', reward: '' };
  var pending = null;
  var said = '';
  var opened = {};
  var boardFilter = '', boardSection = '', proclamationDays = 0, boardRotation = 0;
  var SILHOUETTE = '<svg viewBox="0 0 92 92" aria-hidden="true"><path fill="#765b30" fill-opacity=".65" d="M46 17c-10 0-16 8-16 18 0 8 3 14 7 17l-1 7c-11 3-20 10-22 33h64c-2-23-11-30-22-33l-1-7c4-3 7-9 7-17 0-10-6-18-16-18z"/></svg>';

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'board:' + what); }
    catch (e) { }
  }

  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) {
        return window.thornswoodNet.say(line) === true;
      }
    } catch (e) { }
    return false;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* When a post went up, on this machine's clock: 6:43 PM, 15 Oct. */
  function when(at) {
    var t = Number(at);
    if (!(t > 0)) { return ''; }
    var d = new Date(t);
    var h = d.getHours();
    var m = d.getMinutes();
    var half = h < 12 ? 'AM' : 'PM';
    h = h % 12;
    if (h === 0) { h = 12; }
    return h + ':' + (m < 10 ? '0' : '') + m + ' ' + half + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
  }

  /*
    THE LOOK IS THE PARTY PANEL'S, which is the K panel's. Every colour
    below is one that panel already uses. No :hover and no transitions.
  */
  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483000;display:none;',
    '  background:radial-gradient(ellipse at center,rgba(0,0,0,.50) 0%,rgba(0,0,0,.72) 100%);',
    '  font-family:"Palatino Linotype",Palatino,Georgia,serif;color:#d9cfb4}',
    '#' + ID + '.on{display:grid;place-items:center}',
    '#' + ID + ' .panel{width:720px;max-width:calc(100vw - 48px);height:640px;',
    '  max-height:calc(100vh - 48px);display:grid;grid-template-rows:auto 1fr auto;',
    '  background:rgba(11,10,8,.94);border:1px solid rgba(198,170,109,.42);',
    '  outline:1px solid rgba(198,170,109,.14);outline-offset:4px;',
    '  box-shadow:0 24px 80px rgba(0,0,0,.7);overflow:hidden}',
    '#' + ID + ' h2{margin:0;padding:18px 24px 14px;font-size:26px;font-weight:normal;line-height:1.1;',
    '  color:#f6e9c8;border-bottom:1px solid rgba(198,170,109,.22);display:flex;align-items:baseline;gap:14px}',
    '#' + ID + ' h2 .sub{font-size:14px;color:rgba(217,207,180,.7);font-style:italic}',
    '#' + ID + ' .body{overflow:auto;padding:16px 24px;display:block;',
    '  font-size:16px}',
    '#' + ID + ' .foot{padding:12px 24px;border-top:1px solid rgba(198,170,109,.22);',
    '  display:flex;gap:10px;align-items:center;justify-content:flex-end}',
    '#' + ID + ' .foot .make{margin-right:auto}',
    '#' + ID + ' h3{margin:16px 0 8px;padding-bottom:6px;font-size:12px;letter-spacing:.24em;text-transform:uppercase;',
    '  color:rgba(198,170,109,.85);font-weight:normal;border-bottom:1px solid rgba(198,170,109,.22)}',
    '#' + ID + ' h3:first-child{margin-top:0}',
    '#' + ID + ' .row{display:flex;align-items:center;gap:10px;padding:10px 12px;flex-wrap:wrap;',
    '  border:1px solid rgba(198,170,109,.30);background:rgba(0,0,0,.20);margin-bottom:8px}',
    '#' + ID + ' .row .nm{flex:1;min-width:160px;font-size:16px;line-height:1.35}',
    '#' + ID + ' .row .nm.open{cursor:pointer}',
    '#' + ID + ' .row .meta{font-size:13.5px;color:rgba(217,207,180,.7)}',
    '#' + ID + ' .row .read{flex-basis:100%;white-space:pre-wrap;line-height:1.55;font-size:16px;',
    '  padding:8px 2px 2px;border-top:1px solid rgba(198,170,109,.18)}',
    '#' + ID + ' .row .acts{flex-basis:100%;display:flex;gap:8px;justify-content:flex-end}',
    '#' + ID + ' .tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}',
    '#' + ID + ' button{font-family:inherit;font-style:normal;font-weight:normal;cursor:pointer;',
    '  border:1px solid rgba(198,170,109,.55);background:rgba(0,0,0,.25);color:#e9d19b;',
    '  padding:6px 12px;font-size:15px;line-height:20px;letter-spacing:.14em;text-transform:uppercase;white-space:nowrap}',
    '#' + ID + ' button[data-confirm]{max-width:100%;white-space:normal;overflow-wrap:anywhere}',
    '#' + ID + ' .action-status{flex:1;min-width:0;overflow-wrap:anywhere;color:#e9d19b}',
    '#' + ID + ' button.go{background:#c6aa6d;border-color:#e9d19b;color:#1b1205}',
    '#' + ID + ' .none{color:rgba(217,207,180,.7);font-style:italic;padding:6px 2px}',
    '#' + ID + ' .note{color:rgba(217,207,180,.7);font-size:12.5px;line-height:1.5;margin-top:8px}',
    '#' + ID + ' .said{color:#e9d19b;font-size:14px;line-height:1.5;margin-top:8px}',
    '#' + ID + ' .line{display:flex;gap:8px;align-items:center;margin-bottom:8px}',
    '#' + ID + ' input,#' + ID + ' textarea{font-family:inherit;font-size:16px;color:#d9cfb4;background:rgba(0,0,0,.25);',
    '  border:1px solid rgba(198,170,109,.42);padding:8px 10px;width:100%;box-sizing:border-box}',
    '#' + ID + ' textarea{resize:none;height:220px;line-height:1.5}',
    '#' + ID + ' input.pay{width:110px;flex:none}',
    '#' + ID + ' select{font-family:inherit;font-size:16px;color:#d9cfb4;background:rgba(11,10,8,.94);',
    '  border:1px solid rgba(198,170,109,.42);padding:8px 10px;flex:none}',
    '#' + ID + ' ::-webkit-scrollbar{width:10px;height:10px}',
    '#' + ID + ' ::-webkit-scrollbar-track{background:rgba(0,0,0,.25)}',
    '#' + ID + ' ::-webkit-scrollbar-thumb{background:rgba(198,170,109,.35);border:2px solid transparent;',
    '  background-clip:padding-box;border-radius:6px}',
    '#' + ID + ' ::-webkit-scrollbar-thumb:active{background:rgba(233,209,155,.55);background-clip:padding-box}',
    '#' + ID + ' ::-webkit-scrollbar-corner{background:transparent}'
  ].concat([
    "#ts-board .paper{position:relative;break-inside:avoid;display:block;margin:0 0 20px;padding:20px 15px 13px;color:#2d2416;font-family:Georgia,\"Palatino Linotype\",serif;font-size:13.5px;line-height:1.45;cursor:pointer; background:radial-gradient(ellipse at 80% 90%,rgba(120,80,30,.18),transparent 55%),radial-gradient(ellipse at 15% 20%,rgba(140,100,40,.12),transparent 50%),linear-gradient(180deg,#dccfae,#d2c39f); box-shadow:0 2px 3px rgba(0,0,0,.55),0 10px 18px rgba(0,0,0,.35); clip-path:polygon(0 1%,8% 0,22% 1%,40% 0,61% 1%,79% 0,100% 1%,99% 22%,100% 48%,99% 74%,100% 99%,83% 100%,64% 99%,43% 100%,21% 99%,1% 100%,0 76%,1% 51%,0 27%)}",
    "#ts-board .paper:hover, #ts-board .paper:focus-visible{outline:none;filter:brightness(1.07)}",
    "#ts-board .paper::before{content:\"\";position:absolute;top:7px;left:50%;width:7px;height:7px;margin-left:-3px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#8b8a86,#2b2a28 70%);box-shadow:0 1px 1px rgba(0,0,0,.6)}",
    "#ts-board .paper b{display:block;font-size:15px;font-weight:700;margin-bottom:4px;color:#24190d}",
    "#ts-board .paper .by{display:block;margin-top:8px;font-style:italic;font-size:12.5px;color:#5b4a30}",
    "#ts-board .paper .pay{display:block;margin-top:6px;font-weight:700;color:#4a3210}",
    "#ts-board .paper.job{background:radial-gradient(ellipse at 70% 80%,rgba(120,80,30,.15),transparent 55%),linear-gradient(180deg,#d8cba8,#cdbd97)}",
    "#ts-board .paper.notice{font-size:13px}",
    "#ts-board .paper.wanted{background:radial-gradient(ellipse at 50% 60%,rgba(110,70,25,.22),transparent 65%),linear-gradient(180deg,#cdbb90,#c1ad80);text-align:center}",
    "#ts-board .paper.wanted b{font-size:21px;letter-spacing:.16em;color:#3b1d10;margin-bottom:6px}",
    "#ts-board .paper.wanted svg{display:block;margin:4px auto 8px;width:92px;height:92px}",
    "#ts-board .paper.law{background:linear-gradient(180deg,#e0d6bd,#d6caab);border-top:3px double #5a3a1a}",
    "#ts-board .paper.law .seal{display:block;width:30px;height:30px;margin:8px auto 0;border-radius:50%;background:radial-gradient(circle at 40% 35%,#9a3428,#5e1a12);box-shadow:0 1px 2px rgba(0,0,0,.5)}",
    "#ts-board .paper.haul{background:linear-gradient(180deg,#d4c7a6,#c9b994)}",
    "#ts-board .paper.prices table{font-size:12.5px}",
    "#ts-board .paper.prices td{border:0;padding:1px 0}",
    "#ts-board .paper.prices td+td{text-align:right}",
    "#ts-board .paper.taken::after{content:\"TAKEN\";position:absolute;right:8px;bottom:8px;transform:rotate(-10deg);font:700 12px Georgia,serif;letter-spacing:.2em;color:rgba(120,30,20,.6);border:1.5px solid rgba(120,30,20,.5);padding:0 5px;border-radius:2px}",
    "#ts-board .paper.mine .by::after{content:\" (you)\"}",
    "#ts-board .paper .num{display:none;font:12px \"Segoe UI\",sans-serif;color:#6d5a3a}",
    "#ts-board .paper.old{filter:sepia(.5) brightness(.82) contrast(.9)}",
    "#ts-board .paper .age{display:block;font:12px \"Segoe UI\",sans-serif;color:#6d5a3a;margin-top:4px}",
    "#ts-board .paper{background:#e1d5b9 url(thornswood-board-notice.webp) center/100% 100%;clip-path:none;color:#2e251a;margin:0 0 19px;padding:22px 15px 15px;font-size:14.5px;line-height:1.36;border:0;border-radius:1px 2px 1px 1px;box-shadow:2px 3px 3px #0008,4px 7px 12px #0006;transition:filter .12s}",
    "#ts-board .paper::before{top:7px;left:50%;width:7px;height:7px;background:radial-gradient(circle at 32% 25%,#8d8878 5%,#524b40 38%,#302921 80%);box-shadow:1px 2px 2px #362d1b9c;border:1px solid #42372a}",
    "#ts-board .paper b{font-size:16px;line-height:1.25;color:#2a2118;margin-bottom:7px}",
    "#ts-board .paper .by{font-size:12.7px;color:#594532;margin-top:9px}",
    "#ts-board .paper .pay{font-size:15px;color:#483317}",
    "#ts-board .paper .age, #ts-board .paper .num{color:#61503b}",
    "#ts-board .paper.notice{background-image:url(thornswood-board-notice.webp);font-size:14px;border-radius:1px 5px 2px 1px;clip-path:polygon(0 0,100% 0,100% 97%,92% 98%,80% 97%,63% 99%,43% 98%,22% 100%,0 98%);padding-bottom:18px}",
    "#ts-board .paper.job{background-image:url(thornswood-board-job.webp);border-bottom:1px solid #796443;box-shadow:2px 3px 4px #0009,4px 8px 9px #0004}",
    "#ts-board .paper.job b{border-bottom:1px solid #735a3980;padding-bottom:5px}",
    "#ts-board .paper.job .pay{display:block;border-top:1px solid #75593660;padding-top:6px}",
    "#ts-board .paper.wanted{background-image:url(thornswood-board-wanted.webp);text-align:center;padding:23px 17px 16px;border:1px solid #75553b;box-shadow:2px 4px 4px #0009,4px 8px 14px #0007,inset 0 0 0 4px #b78e55,inset 0 0 0 5px #694c34,inset 0 0 15px #75503277}",
    "#ts-board .paper.wanted b{font-size:25px;letter-spacing:.12em;color:#472b1f;border-bottom:3px double #704e35;padding-bottom:7px;margin-bottom:7px}",
    "#ts-board .paper.wanted svg{display:block;width:84px;height:84px;margin:2px auto 4px;opacity:.9;border-bottom:1px solid #75553b66}",
    "#ts-board .paper.wanted i{display:inline-block;font-style:italic;font-weight:600;margin:5px 0;color:#3f2d1b}",
    "#ts-board .paper.wanted .pay{border-top:3px double #704e35;margin-top:9px;padding-top:7px;font-size:17px}",
    "#ts-board .paper.wanted .by{font-size:12px}",
    "#ts-board .paper.law{background-image:url(thornswood-board-vellum.webp);border:1px solid #b49a64;box-shadow:2px 4px 3px #0009,4px 8px 12px #0005,inset 0 0 0 3px #e6d4a6,inset 0 0 0 4px #9f825466;padding:22px 18px 13px}",
    "#ts-board .paper.law b{font-variant:small-caps;color:#46341e;text-align:center;border-bottom:3px double #8d754c;padding-bottom:7px}",
    "#ts-board .paper.law .seal{width:27px;height:27px;margin:10px auto 0;border-radius:45% 52% 46% 49%;background:radial-gradient(circle at 37% 28%,#a44b38,#833c2b 60%,#512419);border:1px solid #59251b;box-shadow:1px 2px 3px #55311888,inset 0 0 0 3px #974735,inset 0 0 0 4px #5b2a207e}",
    "#ts-board .paper.law .seal::after{content:'\u00c3\u00a2\u00c5\u201c\u00c2\u00a6';display:block;font:18px Georgia,serif;color:#58251c;text-align:center;line-height:25px;text-shadow:0 1px 0 #b45a47}",
    "#ts-board .paper.haul{background-image:url(thornswood-board-ledger.webp);border-left:3px solid #7b6551; padding-left:14px}",
    "#ts-board .paper.haul b{border-bottom:1px solid #8b785d;padding-bottom:6px}",
    "#ts-board .paper.haul .pay{font-variant:small-caps}",
    "#ts-board .paper.prices{background-image:repeating-linear-gradient(0deg,#72604b18 0px,#72604b18 1px,transparent 1px,transparent 23px),url(thornswood-board-vellum.webp);padding-bottom:14px}",
    "#ts-board .paper.prices b{font-variant:small-caps;letter-spacing:.025em;border-bottom:2px solid #8b785d;padding-bottom:6px}",
    "#ts-board .paper.prices table{font-size:13px;width:100%}",
    "#ts-board .paper.prices td{padding:3px 0;border-bottom:1px solid #9c89673d}",
    "#ts-board .paper.old{filter:brightness(.89) saturate(.65)}",
    "#ts-board .paper.taken{padding-bottom:32px}",
    "#ts-board .paper.taken::after{bottom:7px;right:10px;transform:rotate(-7deg);color:#78382e;border:1.4px solid #78382e8e;background:none;font-size:12px}",
    "#ts-board .paper:hover, #ts-board .paper:focus-visible{outline:2px solid #f5dca7;outline-offset:3px;filter:brightness(1.055)}",
    "#ts-board .paper{margin-bottom:24px;isolation:isolate;overflow:visible;border:0; border-radius:2px 4px 7px 1px / 2px 7px 3px 4px;box-shadow:none;filter:drop-shadow(2px 4px 3px #100a06a8) drop-shadow(2px 7px 7px #140b0755);background:transparent!important;clip-path:none!important;}",
    "#ts-board .paper::after{z-index:2}",
    "#ts-board .paper .surface{position:absolute;inset:0;z-index:-1;background-image:linear-gradient(165deg,#fff5d82d 0%,transparent 13%,transparent 42%,#8b633a1c 43%,#fff2d64d 44%,transparent 49%,transparent 75%,#6f4c2929 76%,#ffefcd30 77%,transparent 80%), url(thornswood-board-notice.webp);background-size:100% 100%;border-radius:2px 5px 2px 2px;clip-path:polygon(0 3%,9% 1%,25% 2%,42% 0,60% 1%,77% .5%,96% 2%,99% 6%,98% 25%,100% 46%,98% 66%,100% 90%,97% 98%,82% 97%,62% 99%,43% 98%,24% 100%,3% 97%,0 89%,1% 72%,0 49%,1% 25%);box-shadow:inset 0 0 10px #66472444}",
    "#ts-board .paper.notice:nth-of-type(odd) .surface{clip-path:polygon(2% 1%,18% 0,37% 2%,60% 0,78% 1%,99% 0,98% 17%,100% 37%,99% 58%,100% 82%,97% 96%,86% 97%,69% 99%,50% 97%,28% 100%,1% 99%,0 81%,2% 65%,0 26%)}",
    "#ts-board .paper.job .surface{background-image:linear-gradient(168deg,#fff2d345,transparent 15%,transparent 47%,#77512b24 48%,#ffedc13d 49%,transparent 54%,transparent 90%,#5b361b38),url(thornswood-board-job.webp);clip-path:polygon(1% 1%,20% 0,38% 1%,57% 0,79% 1%,99% 0,100% 16%,98% 43%,100% 65%,99% 98%,88% 99%,72% 98%,52% 100%,27% 99%,0 97%,1% 75%,0 51%,2% 27%)}",
    "#ts-board .paper.law .surface{background-image:linear-gradient(174deg,#fff9e140,transparent 32%,#7e59321a 33%,#fff2ce29 34%,transparent 39%,transparent 87%,#815a301e),url(thornswood-board-vellum.webp);clip-path:polygon(1% 0,28% 1%,56% 0,82% 1%,99% 0,100% 23%,99% 58%,100% 86%,98% 99%,74% 98%,47% 100%,18% 99%,1% 98%,0 80%,1% 45%,0 21%);box-shadow:inset 0 0 0 4px #ddc89c,inset 0 0 0 5px #9f8254aa,inset 0 0 13px #86664355}",
    "#ts-board .paper.wanted .surface{background-image:linear-gradient(163deg,#fff2c62e,transparent 18%,transparent 41%,#78523124 42%,#ffebc160 43%,transparent 49%,transparent 81%,#82552b3d 82%,#fbe3b035 83%,transparent 89%),url(thornswood-board-wanted.webp);clip-path:polygon(1% 1%,21% 0,42% 1%,63% 0,80% 1%,99% 0,100% 15%,99% 34%,100% 56%,99% 80%,98% 98%,84% 99%,67% 98%,46% 100%,23% 99%,1% 98%,0 81%,1% 61%,0 38%,1% 19%);box-shadow:inset 0 0 0 4px #d4a965,inset 0 0 0 5px #795435,inset 0 0 12px #86603980}",
    "#ts-board .paper.haul .surface{background-image:linear-gradient(155deg,transparent 45%,#624c3226 46%,#e4d6bd55 47%,transparent 51%),url(thornswood-board-ledger.webp);box-shadow:inset 5px 0 #877157a0,inset 0 0 14px #755f4540}",
    "#ts-board .paper.prices .surface{background-image:repeating-linear-gradient(0deg,#72604b18 0px,#72604b18 1px,transparent 1px,transparent 23px),url(thornswood-board-vellum.webp);clip-path:polygon(1% 0,25% 1%,50% 0,77% 1%,100% 0,99% 24%,100% 50%,99% 73%,100% 98%,77% 99%,51% 98%,25% 100%,0 99%,1% 72%,0 48%,1% 23%)}",
    "#ts-board .paper:hover, #ts-board .paper:focus-visible{filter:drop-shadow(2px 4px 3px #100a06a8) brightness(1.065)}",
    "#ts-board .paper.old{filter:drop-shadow(2px 4px 3px #100a06a8) brightness(.9) saturate(.7)}",
    "#ts-board .paper.law .seal::after{content:'\\2726'}",
    "#ts-board .paper.law, #ts-board .paper.wanted, #ts-board .paper.job, #ts-board .paper.haul{box-shadow:none;border:0}",
    "#ts-board .panel{width:1360px;height:890px;max-width:calc(100vw - 70px);max-height:calc(100vh - 70px);background:#302216 url(thornswood-board-wood.webp) center/cover;border:1px solid #775d3d;outline:0;box-shadow:0 25px 80px #000a;grid-template-columns:minmax(0,1fr) 215px;grid-template-rows:auto minmax(0,1fr)}",
    "#ts-board h2{grid-column:1;background:#302216ad;padding:17px 22px;font-variant:small-caps;letter-spacing:.05em;align-items:center;color:#f6e9c8}",
    "#ts-board h2 .sub{font:12px Georgia,serif;color:#dfd1b1}",
    "#ts-board .body{grid-column:1;grid-row:2;background:#20140845;padding:20px 26px}",
    "#ts-board .foot{grid-column:2;grid-row:1/3;flex-direction:column;align-items:stretch;justify-content:flex-start;padding:18px 12px;background:#171916f0;border:0;gap:9px}",
    "#ts-board .foot .make{margin-right:0}",
    "#ts-board .foot .action-status{order:10;flex:none}",
    "#ts-board .foot button{font:14px/1.4 \"Segoe UI\",sans-serif;letter-spacing:0;text-transform:none;white-space:normal;text-align:left;padding:10px 13px}",
    "#ts-board .foot button.go{background-color:#c6aa6d;background-image:linear-gradient(#d4bb85,#aa8a52);color:#20180d;border-radius:3px}",
    "#ts-board .foot .shut{order:8}",
    "#ts-board .board-search{margin-left:auto;max-width:245px;font:13px \"Segoe UI\",sans-serif;padding:7px 10px;letter-spacing:0}",
    "#ts-board .paper-wall{column-width:226px;column-gap:26px;padding:6px 4px 12px;max-width:100%;overflow:hidden}",
    "#ts-board .paper{position:relative;display:inline-block;box-sizing:border-box;width:100%;break-inside:avoid;color:#2e251a;overflow-wrap:anywhere;transform:rotate(-.8deg)}",
    "#ts-board .paper:nth-child(3n){transform:rotate(1deg)}",
    "#ts-board .paper:nth-child(3n+1){transform:rotate(-1.4deg)}",
    "#ts-board .paper .surface{pointer-events:none}",
    "#ts-board .paper h4{font:bold 17px/1.2 Georgia,serif;margin:0 0 7px;color:#2a2118}",
    "#ts-board .paper .copy{white-space:pre-wrap;margin:0;font-size:15px}",
    "#ts-board .paper .by{font:italic 13px/1.4 Georgia,serif;color:#574531;margin:9px 0 0}",
    "#ts-board .paper .pay{font:bold 15px/1.4 Georgia,serif;border-top:1px solid #795e3866;margin:8px 0 4px;padding-top:5px;color:#483317}",
    "#ts-board .paper.job h4,#ts-board .paper.haul h4{border-bottom:1px solid #735a3980;padding-bottom:6px}",
    "#ts-board .paper.wanted h4{font:bold 25px Georgia,serif;letter-spacing:.12em;border-bottom:3px double #704e35;padding-bottom:6px;color:#472b1f}",
    "#ts-board .paper.wanted .description{display:block;font-weight:700;font-style:italic;margin-bottom:4px}",
    "#ts-board .paper.wanted .pay{border-top:3px double #704e35}",
    "#ts-board .paper.law h4,#ts-board .paper.prices h4{font-variant:small-caps;text-align:center;border-bottom:3px double #86633a;padding-bottom:6px}",
    "#ts-board .paper .taken-mark{display:table;margin:2px 0 0 auto;transform:rotate(-7deg);color:#78382e;border:1px solid #78382e8e;padding:1px 4px;letter-spacing:.13em;font:bold 12px Georgia,serif}",
    "#ts-board .paper .tools{margin-top:8px;gap:5px;justify-content:flex-start}",
    "#ts-board .paper button{color:#4c321e;border:1px solid #77573c;background:#efe2be55;letter-spacing:0;text-transform:none;white-space:normal;font:12px/1.3 Georgia,serif;padding:4px 8px}",
    "#ts-board .paper button.go{color:#302313;background:#b9945b66;border-color:#8b6945}",
    "#ts-board .paper button:focus-visible,#ts-board .paper button:hover{background:#5c442c;color:#f6e9c8}",
    "#ts-board .paper .copy.preview{display:-webkit-box;-webkit-line-clamp:5;-webkit-box-orient:vertical;overflow:hidden}",
    "#ts-board .paper[hidden]{display:none}",
    "#ts-board .panel-section{padding:14px 20px;background:#100d09da;border:1px solid #816747;margin-top:15px}",
    "#ts-board .panel-section[hidden]{display:none}",
    "@media(max-width:840px){#ts-board .panel{grid-template-columns:minmax(0,1fr) 155px;max-width:calc(100vw - 20px);max-height:calc(100vh - 20px)}#ts-board .body{padding:12px}#ts-board h2{font-size:19px;flex-wrap:wrap}#ts-board .foot{padding:12px 7px}}"
  ]).join('\n');

  function build() {
    if (root) { return; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    // Make a post is in the foot, apart from the list, so it stays put while
    // the posts above it scroll (#2554).
    root.innerHTML =
      '<div class="panel"><h2>Notice board</h2><div class="body"></div>' +
      '<div class="foot"><span class="action-status" id="' + ID + '-action-status" role="status" aria-live="polite"></span>' +
      '<button class="go make" data-do="compose">Pin a note</button>' +
      '<button data-section="jobs">My jobs</button><button data-section="letter">Write a letter</button><button data-section="parcel">Send a parcel</button>' +
      '<button data-section="haul">Send a haul</button><button data-section="prices">Leave a price list</button>' +
      '<button data-section="fees">Board fees</button><button data-section="move">Move the board</button>' +
      '<button class="shut" data-do="close">Close</button></div></div>';
    document.body.appendChild(root);
    root.addEventListener('input', resetTakedown);
    function editBoardField(ev) { if (boardFieldError && (!boardFieldError.field || ev.target === boardFieldError.field)) clearBoardFieldError(); }
    root.addEventListener('input', editBoardField);
    root.addEventListener('change', editBoardField);
    root.addEventListener('input', function (ev) { rememberSubmissions(ev.target); });
    root.addEventListener('change', function (ev) { rememberSubmissions(ev.target); });
    root.addEventListener('click', function (ev) {
      if (takedownArm && ev.target !== takedownArm.button) resetTakedown();
    }, true);
    root.addEventListener('keydown', function (ev) {
      if (!shown || (ev.key !== 'Enter' && ev.key !== ' ')) return;
      if (takedownHeld) { ev.preventDefault(); ev.stopPropagation(); return; }
      var b = ev.target;
      if (!b || b.tagName !== 'BUTTON' || b.getAttribute('data-do') !== 'unpin') return;
      ev.preventDefault(); ev.stopPropagation();
      if (ev.repeat) return;
      takedownHeld = ev.key; b.click();
    }, true);
    document.addEventListener('keyup', function (ev) {
      if (ev.key === takedownHeld) { takedownHeld = ''; ev.preventDefault(); }
    });
    window.addEventListener('blur', function () { takedownHeld = ''; resetTakedown(); });
    root.addEventListener('click', function (e) {
      if (e.target === root) { close(); }
    });
  }

  function field(id) {
    var el = document.getElementById(id);
    return el ? String(el.value || '').trim() : '';
  }

  // The drafts stay in this page only. Input revisions also catch edit-away
  // and edit-back; direct DOM changes are read before sends and owner pushes.
  function rememberSubmissions(edited) {
    if (!root) return;
    ['letter', 'haul', 'parcel'].forEach(function (kind) {
      var draft = submissionDrafts[kind], changed = false;
      Object.keys(draft.values).forEach(function (id) {
        var box = root.querySelector('#' + ID + '-' + id);
        if (!box || !root.contains(box)) return;
        var value = String(box.value || '');
        if (draft.values[id] !== value || edited === box) changed = true;
        draft.values[id] = value;
      });
      if (changed) draft.revision++;
    });
  }

  function submissionOwnerOf(value) {
    var envelope = value && value.boardSubmissions, owner = envelope && envelope.owner;
    if (!owner || !Number.isSafeInteger(owner.profileId) || owner.profileId <= 0 || value.me !== owner.profileId ||
        typeof owner.actorDesc !== 'string' || !owner.actorDesc ||
        typeof owner.runtime !== 'string' || !/^[1-9][0-9]{0,19}$/.test(owner.runtime)) return null;
    return JSON.stringify([owner.profileId, owner.actorDesc, owner.runtime]);
  }

  function showSubmissionStatus() {
    if (!root) return;
    actionStatus(submissionSaid + (olderUnconfirmed ?
      ' An earlier send is still unconfirmed. Check the board before sending it again.' : ''));
  }

  function acceptSubmissionResults(value) {
    var owner = submissionOwnerOf(value);
    if (owner !== submissionOwner) {
      if (submissions.length) olderUnconfirmed = true;
      submissions = []; submissionOwner = owner;
    }
    var board = value && value.board;
    var hold = board && board.here && typeof board.hold === 'string' ? board.hold : null;
    if (hold !== submissionHold) { submissionContext++; submissionHold = hold; }
    var results = value && value.boardSubmissions && value.boardSubmissions.results;
    if (!owner || !Array.isArray(results) || results.length > 32) return;
    var accepted = 0, kept = { letter: false, haul: false, parcel: false }, reset = { letter: false, haul: false, parcel: false };
    results.forEach(function (result) {
      if (!result || result.status !== 'posted' || (result.kind !== 'letter' && result.kind !== 'haul' && result.kind !== 'parcel') ||
          typeof result.id !== 'string' || !/^[0-9a-f]{32}$/.test(result.id) || typeof result.hold !== 'string') return;
      var at = -1;
      for (var i = 0; i < submissions.length; i++) {
        var candidate = submissions[i];
        if (candidate.id === result.id && candidate.kind === result.kind && candidate.hold === result.hold && candidate.owner === owner) { at = i; break; }
      }
      if (at < 0) return;
      var sent = submissions.splice(at, 1)[0], draft = submissionDrafts[sent.kind];
      accepted++;
      if (sent.context !== submissionContext || sent.hold !== submissionHold || sent.revision !== draft.revision ||
          sent.snapshot !== JSON.stringify(draft.values)) {
        // A reset earlier in this result batch is not a newer form edit.
        if (!reset[sent.kind]) kept[sent.kind] = true;
        return;
      }
      reset[sent.kind] = true; kept[sent.kind] = false;
      var reason = ID + '-' + sent.kind + '-reason';
      if (boardFieldError && boardFieldError.token === reason) clearBoardFieldError();
      Object.keys(draft.values).forEach(function (id) { draft.values[id] = ''; });
      if (sent.kind === 'haul') draft.values.dest = board && board.dests && board.dests[0] ? String(board.dests[0].hold || '') : '';
      draft.revision++;
      Object.keys(draft.values).forEach(function (id) {
        var box = root && root.querySelector('#' + ID + '-' + id);
        if (box && root.contains(box)) box.value = draft.values[id];
      });
    });
    if (accepted) submissionSaid = (accepted === 1 ? 'The post was saved.' : 'The posts were saved.') +
      (kept.letter || kept.haul || kept.parcel ? ' Your newer draft is kept.' : '');
    showSubmissionStatus();
  }

  function sendSubmission(kind, fields) {
    rememberSubmissions();
    var board = data && data.board;
    if (!board || !board.here || typeof board.hold !== 'string') return;
    var owner = submissionOwnerOf(data);
    if (!owner || owner !== submissionOwner) {
      submissionSaid = 'Your character could not be checked. Nothing was sent; your draft is kept.'; showSubmissionStatus(); return;
    }
    var id = '', line;
    try {
      if (!window.crypto || !window.crypto.getRandomValues) throw new Error('no request identity');
      var bytes = new Uint8Array(16); window.crypto.getRandomValues(bytes);
      for (var n = 0; n < bytes.length; n++) id += ('0' + bytes[n].toString(16)).slice(-2);
      if (submissions.some(function (sent) { return sent.id === id; })) throw new Error('request identity repeated');
      line = '/board-submit-v1 ' + JSON.stringify([kind, id, board.hold, JSON.parse(owner)].concat(fields));
      if (line.length > 8200) throw new Error('post too long');
    } catch (e) {
      submissionSaid = 'This post could not be prepared. Nothing was sent; your draft is kept.'; showSubmissionStatus(); return;
    }
    var draft = submissionDrafts[kind], sent = null;
    var snapshot = JSON.stringify(draft.values);
    // The canonical wire may be short even when discarded pay formatting
    // is huge. Bound retained correlation data without blocking that post.
    if (owner && owner === submissionOwner && snapshot.length <= 8200) {
      sent = {id:id,kind:kind,hold:board.hold,owner:owner,context:submissionContext,
        revision:draft.revision,snapshot:snapshot};
      if (submissions.length === 16) { submissions.shift(); olderUnconfirmed = true; }
      submissions.push(sent);
    }
    submissionSaid = sent ? 'Waiting for the board to confirm this post.' : 'This post is unconfirmed. Your draft is kept.';
    showSubmissionStatus();
    // Install the record before calling the bridge: it may deliver a real
    // committed owner result reentrantly, even if its send later throws.
    if (!net(line) && (!sent || submissions.indexOf(sent) >= 0)) {
      submissionSaid = 'This post is unconfirmed. Your draft is kept.'; showSubmissionStatus();
    }
  }

  // Own the exact note, description token and native error installed here.
  // Replaced notes, newer messages and other validation owners survive cleanup.
  function clearBoardFieldError() {
    var error = boardFieldError;
    if (!error) return;
    boardFieldError = null;
    var field = error.field;
    if (field) {
      var ownsValidity = field.validity.customError && field.validationMessage === error.reason;
      var newerError = field.validity.customError && !ownsValidity;
      if (ownsValidity) field.setCustomValidity(error.custom);
      if (field.getAttribute('aria-invalid') === 'true' && !newerError) {
        if (error.invalid == null) field.removeAttribute('aria-invalid');
        else field.setAttribute('aria-invalid', error.invalid);
      }
      var currentNote = root.querySelector('#' + error.token);
      if (error.added && (!currentNote || (currentNote === error.note && error.note.textContent === error.reason))) {
        var now = field.getAttribute('aria-describedby');
        var remaining = now === error.installed ? error.described :
          String(now || '').split(/\s+/).filter(function (id) { return id && id !== error.token; }).join(' ');
        if (remaining == null || remaining === '') field.removeAttribute('aria-describedby');
        else field.setAttribute('aria-describedby', remaining);
      }
    }
    if (error.note.textContent === error.reason) {
      error.note.textContent = ''; error.note.style.display = 'none';
    }
  }

  function showBoardReason(noteId, reason) {
    var note = root.querySelector('#' + ID + '-' + noteId);
    if (!note || !root.contains(note)) return null;
    boardFieldError = {field:null,reason:reason,note:note,token:note.id};
    note.textContent = reason; note.style.display = 'block';
    return boardFieldError;
  }

  function needBoardField(id, value, reason, noteId) {
    var field = root.querySelector('#' + ID + '-' + id);
    if (!field || !root.contains(field)) return false;
    if (value) return true;
    var error = showBoardReason(noteId, reason);
    if (!error) return false;
    var described = field.getAttribute('aria-describedby');
    var added = String(described || '').split(/\s+/).indexOf(error.token) < 0;
    var installed = added ? (described ? described + ' ' : '') + error.token : described;
    error.field = field; error.custom = field.validity.customError ? field.validationMessage : '';
    error.invalid = field.getAttribute('aria-invalid'); error.described = described;
    error.added = added; error.installed = installed;
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', installed);
    field.setCustomValidity(reason); field.focus(); field.reportValidity();
    return false;
  }

  /* The newest number on the wall: what a post sent now will be above. */
  function topN(b) {
    var wall = (b && b.wall) || [];
    var top = 0;
    for (var i = 0; i < wall.length; i++) { top = Math.max(top, Number(wall[i].n) || 0); }
    return top;
  }

  function isUp(b) {
    if (!pending) { return false; }
    if (pending.hold !== b.hold || draft.title !== pending.title || draft.body !== pending.body ||
        draft.kind !== pending.kind || (pending.kind !== 'notice' && Number(draft.reward) !== pending.reward)) return false;
    var wall = (b && b.wall) || [];
    for (var i = 0; i < wall.length; i++) {
      var r = wall[i];
      // Match the complete published text, not merely a newer same-title row.
      // An older accepted post must not erase what is being written now.
      if ((r.mine || (r.office && pending.kind === 'proclamation')) && !r.letter && !r.haul && r.title === pending.title && r.text === pending.body &&
          !!r.job === (pending.kind === 'job' || pending.kind === 'wanted') && !!r.wanted === (pending.kind === 'wanted') &&
          (!r.job || Number(r.reward) === pending.reward) &&
          Number(r.n) > pending.top) { return true; }
    }
    return false;
  }

  /* A notice or a job (#2554); a letter and a haul keep their one line. */
  function plain(row) { return !row.letter && !row.haul; }

  function draw() {
    rememberSubmissions();
    resetTakedown();
    clearBoardFieldError();
    showSubmissionStatus();
    if (!root) { return; }
    var title = root.querySelector('h2');
    var body = root.querySelector('.body');
    var make = root.querySelector('.make');
    var b = data && data.board;
    if (!b || !b.here) {
      title.innerHTML = 'Notice board';
      put(body, '<div class="none">Step up to the board.</div>');
      formDrawn = false;
      if (make) { make.style.display = 'none'; }
      return;
    }
    var titleText = esc((b.where || 'Notice board') + (/Hold$/i.test(b.where || '') ? '' : ' Hold')) +
      ' <span class="sub">One board per hold</span><input class="board-search" aria-label="Find on every paper" placeholder="Find on every paper">';
    if (window.thornswoodDialog) window.thornswoodDialog.patch(title, titleText, b.hold);
    else title.innerHTML = titleText;
    var search = title.querySelector('.board-search');
    if (search) { search.value = boardFilter; search.oninput = function () { boardFilter = this.value; filterPapers(); }; }
    if (isUp(b)) {
      pending = null;
      said = '';
      composing = false;
      draft = { kind: draft.kind, title: '', body: '', reward: '' };
    }
    if (make) { make.style.display = composing ? 'none' : ''; }
    var pricesButton = root.querySelector('[data-section="prices"]');
    if (pricesButton) pricesButton.style.display = (b.submit || []).length ? '' : 'none';
    var feeButton = root.querySelector('[data-section="fees"]');
    if (feeButton) feeButton.style.display = b.steward ? '' : 'none';
    var moveButton = root.querySelector('[data-section="move"]');
    if (moveButton) moveButton.style.display = b.steward || b.staff ? '' : 'none';
    if (composing) { drawForm(body); return; }
    formDrawn = false;
    drawList(b, body);
  }

  function drawList(b, body) {
    var out = '<div class="paper-wall">';
    var wall = b.wall || [];
    if (!wall.length) { out += '<div class="none">Nothing on it.</div>'; }
    for (var i = 0; i < wall.length; i++) {
      var row = wall[i];
      var tools = '';
      /*
        Take down stays on the row, for the poster and for a guard of this
        hold, who takes down any post on its board (#502). Pay the reward is
        the poster's, once somebody has taken the job (#2554). A wanted
        poster (#4565) is the law's: a guard of this hold confirms its
        bounty, once somebody has taken it and that guard is not who took
        it, and only a guard or the Jarl takes it down.
      */
      if (plain(row) && row.job && !row.wanted && row.mine && row.taken) {
        tools += '<button class="go" data-do="paid" data-n="' + esc(row.n) + '">Pay the reward</button>';
      }
      if (plain(row) && row.wanted && row.taken && !row.held && !row.mine && (b.bountyGuard || (row.writtenBounty && (b.steward || b.staff)))) {
        tools += '<button class="go" data-do="paid" data-n="' + esc(row.n) + '">' + (row.writtenBounty ? 'Settled' : 'Confirm the bounty') + '</button>';
      }
      if (row.wanted ? (b.guard || b.steward || b.staff)
          : ((row.mine && !(row.job && row.taken)) || b.steward || b.staff || b.guard)) {
        tools += '<button data-do="unpin" data-n="' + esc(row.n) + '">Take down</button>';
      }
      if (row.held) {
        tools += '<button data-do="drop" data-n="' + esc(row.n) + '">' +
          (row.haul ? 'Hand it back' : 'Put it back') + '</button>';
      }
      var key = 'w' + row.n;
      var isOpen = !!opened[key];
      var kind = row.wanted ? 'wanted' : row.office ? 'law' : row.prices ? 'prices' : row.haul ? 'haul' : row.job ? 'job' : 'notice';
      var heading = row.wanted ? 'Wanted' : row.title || (row.parcel ? 'Parcel, ' + row.name : row.letter ? 'Letter, ' + row.name : row.haul ? 'Haul' : 'Notice');
      var text = String(row.text || '');
      var old = row.at > 0 && Date.now() - row.at > 14 * 86400000;
      var taken = row.taken ? (b.guard || b.steward || b.staff ? 'Taken by ' + row.taken : 'Taken') : '';
      if (row.job && !row.taken && !row.mine && (!row.haul || b.company)) {
        tools = '<button class="go" data-do="take" data-n="' + esc(row.n) + '">' + (row.haul ? 'Accept' : 'Take') + '</button>' + tools;
      }
      out += '<article class="paper ' + kind + (old ? ' old' : '') + '" data-search-paper="' + esc([heading, row.title, row.name, text, taken].join(' ')) + '">' +
        '<span class="surface" aria-hidden="true"></span><h4>' + esc(heading) + '</h4>';
      if (row.wanted) out += SILHOUETTE + '<span class="description">' + esc(row.title) + '</span>';
      out += '<p class="copy' + (isOpen ? '' : ' preview') + '">' + esc(text) + '</p>';
      if (row.reward > 0) out += '<div class="pay">' + esc(String(row.reward)) + ' gold' + (row.wanted ? ' bounty' : '') + '</div>';
      out += '<div class="by">' + esc(row.name) + (row.at ? ', ' + esc(when(row.at)) : '') + (row.mine ? ' (you)' : '') + '</div>';
      if (row.office) out += '<div class="age">' + (row.expiresAt ? '<span data-expires="' + esc(row.expiresAt) + '"></span>' : 'Until taken down') + '</div><span class="seal" aria-hidden="true">&#10022;</span>';
      if (old) out += '<div class="age">Over 14 days up</div>';
      if (taken) out += '<span class="taken-mark">' + esc(taken) + '</span>';
      if (text) tools = '<button data-do="open" data-key="' + key + '">' + (isOpen ? 'Hide' : 'Read') + '</button>' + tools;
      if (tools) out += '<div class="tools">' + tools + '</div>';
      out += '</article>';
    }
    (b.pricePapers || []).forEach(function (list) {
      var prices = Array.isArray(list.prices) ? list.prices : [];
      var searchable = [list.name].concat(prices.map(function (item) { return item.name; })).join(' ');
      out += '<article class="paper prices" data-search-paper="' + esc(searchable) + '"><span class="surface" aria-hidden="true"></span><h4>' + esc(list.name) + '</h4><table><tbody>';
      prices.forEach(function (item) {
        out += '<tr><td>' + esc(item.name) + '</td><td>' + esc(item.buy == null ? '' : item.buy) + (item.sell == null ? '' : ' / ' + esc(item.sell)) + '</td></tr>';
      });
      out += '</tbody></table><div class="by">' + (list.at ? esc(when(list.at)) : '') + '</div></article>';
    });
    out += '</div>';
    var older = Number(b.older) || 0;
    if (older > 0) {
      out += '<div class="note">' + esc(String(older)) + (older === 1 ? ' older one is' : ' older ones are') +
        ' up and not on the wall.</div>';
    }
    /*
      YOUR JOBS (#1627): every job you have taken, in every town, which was
      /jobs. A job goes back only at the board it came from, so Put it back
      is on the rows of this board and the others say where theirs is.
    */
    var jobs = b.jobs || [];
    out += '<section class="panel-section" data-board-section="jobs"><h3>Your jobs</h3>';
    if (!jobs.length) { out += '<div class="none">You have taken none.</div>'; }
    for (var j = 0; j < jobs.length; j++) {
      var mine = jobs[j];
      var what = mine.parcel ? 'Parcel' : mine.letter ? 'Letter' : (mine.haul ? 'Haul' : (mine.wanted ? 'Wanted' : 'Job'));
      var jkey = 'j' + mine.hold + ':' + mine.n;
      var jopen = !!opened[jkey];
      var line = plain(mine)
        ? esc(mine.title) + '<br><span class="meta">' + esc(String(Number(mine.reward) || 0)) + ' gold reward</span>'
        : esc(mine.text);
      out += '<div class="row"><span class="nm"><b>' + esc(mine.n) + '.</b> ' + what + ', ' +
        esc(mine.where || mine.hold) + ', for ' + esc(mine.name) + '<br>' + line +
        '</span><span class="tools">';
      if (plain(mine)) {
        out += '<button data-do="open" data-key="' + jkey + '">' + (jopen ? 'Hide' : 'Read') + '</button>';
      }
      if (mine.hold === b.hold) {
        out += '<button data-do="drop" data-n="' + esc(mine.n) + '">' +
          (mine.haul ? 'Hand it back' : 'Put it back') + '</button>';
      } else {
        out += '<span class="none">Back at ' + esc(mine.where || mine.hold) + '</span>';
      }
      out += '</span>';
      if (plain(mine) && jopen) { out += '<div class="read">' + esc(mine.text) + '</div>'; }
      out += '</div>';
    }
    /*
      A LETTER (#1595, docs/systems/noticeboards.md): who it is for and the
      words, up to 300 characters. Who it is for is one character, picked
      from your friends, the server's letterTo (#4834): the pick sends that
      character's profile id, so two people with the same name are never
      confused, and only that character can be handed it.
    */
    out += '</section>';
    var letterTo = Array.isArray(b.letterTo) ? b.letterTo : [];
    out += '<section class="panel-section" data-board-section="letter"><h3>Write a letter</h3>';
    if (!letterTo.length) {
      out += '<div class="none">' + esc(NO_FRIENDS) + '</div>';
    } else {
      out += '<div class="line">' + pickAddressee('to', 'Letter recipient', letterTo) + '</div>';
      out += '<div class="line"><input id="' + ID + '-letter" aria-label="Letter text" maxlength="300" placeholder="the letter">' +
        '<button class="go" data-do="letter">Post the letter</button></div>';
      out += '<div class="said" id="' + ID + '-letter-reason" role="status" aria-live="polite" style="display:none"></div>';
      var letterFee=b.fees&&Number.isInteger(b.fees.letter)?b.fees.letter:20;
      out += '<div class="note">'+(letterFee+15)+' gold: '+letterFee+' for the board, and 15 held for whoever carries it, paid to them ' +
        'when they hand it to the friend you picked, and to nobody else. Up to 300 characters. Only that friend reads it. ' +
        'Taken down before then, the 15 comes back to you.</div>';
    }
    /*
      A PARCEL (#4560, docs/systems/noticeboards.md): a letter with one
      stack from your pack in it, and a courier pay you name, at least the
      server's parcelPayMin. The pack list is the server's; it checks the
      stack, the count and the pay again when the parcel arrives.
    */
    out += '</section>';
    var pack = b.pack || [];
    var payMin = Number(b.parcelPayMin) || 15;
    out += '<section class="panel-section" data-board-section="parcel"><h3>Send a parcel</h3>';
    if (!letterTo.length) {
      out += '<div class="none">' + esc(NO_FRIENDS) + '</div>';
    } else if (!pack.length) {
      out += '<div class="none">Nothing in your pack that can go in a parcel.</div>';
    } else {
      out += '<div class="line">' + pickAddressee('p-to', 'Parcel recipient', letterTo) + '</div>';
      out += '<div class="line"><select id="' + ID + '-p-item" aria-label="What goes in the parcel">';
      for (var q = 0; q < pack.length; q++) {
        out += '<option value="' + esc(pack[q].slot + ':' + pack[q].baseId) + '">' + esc(pack[q].what) +
          (Number(pack[q].count) > 1 ? ' (' + esc(String(pack[q].count)) + ')' : '') + '</option>';
      }
      out += '</select><input class="pay" id="' + ID + '-p-count" aria-label="How many go in the parcel" placeholder="how many"></div>';
      out += '<div class="line"><input id="' + ID + '-p-letter" aria-label="Parcel letter" maxlength="300" placeholder="a letter to go with it"></div>';
      out += '<div class="line"><input class="pay" id="' + ID + '-p-pay" aria-label="Parcel courier pay in gold" placeholder="pay">' +
        '<button class="go" data-do="parcel">Send the parcel</button></div>';
      out += '<div class="said" id="' + ID + '-parcel-reason" role="status" aria-live="polite" style="display:none"></div>';
      var parcelFee=b.fees&&Number.isInteger(b.fees.parcel)?b.fees.parcel:20;
      out += '<div class="note">'+parcelFee+' gold for the board, and a courier pay you name, ' + esc(String(payMin)) +
        ' or more, held for whoever carries it. What you pick leaves your pack with the gold and goes into ' +
        'the pack of the friend you picked when the courier hands it to them, and to nobody else. Only they read the letter. ' +
        'Taken down before then, the pay comes back to you and what was in it waits in this hold\'s drop box for you.</div>';
    }
    /*
      A HAUL (#1393, docs/systems/trading-company.md): a job with a pay and a
      town it goes to. The towns are every board but this one, from the
      server.
    */
    out += '</section><section class="panel-section" data-board-section="haul">';
    var dests = b.dests || [];
    if (dests.length) {
      out += '<h3>Send a haul</h3>';
      out += '<div class="line"><input class="pay" id="' + ID + '-pay" aria-label="Haul pay in gold" placeholder="pay">' +
        '<select id="' + ID + '-dest" aria-label="Where the haul goes">';
      for (var d = 0; d < dests.length; d++) {
        out += '<option value="' + esc(dests[d].hold) + '">' + esc(dests[d].where) + '</option>';
      }
      out += '</select></div>';
      out += '<div class="line"><input id="' + ID + '-haul" aria-label="Haul cargo" placeholder="what it carries">' +
        '<button class="go" data-do="haul">Send a haul</button></div>';
      out += '<div class="said" id="' + ID + '-haul-reason" role="status" aria-live="polite" style="display:none"></div>';
      var haulFee=b.fees&&Number.isInteger(b.fees.haul)?b.fees.haul:30;
      out += '<div class="note">'+haulFee+' gold for the board, and the pay, both held with this hold. ' +
        'At the town it goes to, you or a steward confirm it on that board, and the hauler is paid. ' +
        'The company keeps a tenth of the pay, and nothing under 10. Handed back or taken down ' +
        'before then, the pay comes back to you and the '+haulFee+' stays.</div>';
    }
    var come = b.arrivals || [];
    if (come.length) {
      out += '<h3>Hauls that came here</h3>';
      for (var a = 0; a < come.length; a++) {
        var h = come[a];
        out += '<div class="row"><span class="nm">From ' + esc(h.where || h.from) + ', ' + esc(h.name) +
          ', carried by ' + esc(h.hauler) + '<br>' + esc(h.text) + '<br>' + esc(h.hauler) + ' is paid ' +
          esc(String(h.pay - h.kept)) + (h.kept ? ', and the company keeps ' + esc(String(h.kept)) : '') +
          '.</span><span class="tools"><button class="go" data-do="done" data-from="' + esc(h.from) +
          '" data-n="' + esc(h.n) + '">Confirm</button></span></div>';
      }
    }
    out += '</section><section class="panel-section" data-board-section="prices"><h3>Leave a price list</h3>';
    var lists = b.submit || [];
    if (!lists.length) { out += '<div class="none">No list you can leave.</div>'; }
    for (var s = 0; s < lists.length; s++) {
      out += '<div class="row"><span class="nm">' + esc(lists[s].name) +
        '</span><span class="tools"><button class="go" data-do="submit" data-id="' +
        esc(lists[s].id) + '">Leave the list</button></span></div>';
    }
    out += '</section>';
    if (b.steward) {
      out += '<section class="panel-section" data-board-section="fees"><h3>Board fees</h3>';
      ['notice','job','letter','parcel','haul'].forEach(function (type) {
        var fee = b.fees && b.fees[type];
        out += '<div class="line"><label for="' + ID + '-fee-' + type + '">' + (type==='job'?'Job and wanted poster':type.charAt(0).toUpperCase()+type.slice(1)) + '</label>' +
          '<input class="pay" id="' + ID + '-fee-' + type + '" aria-label="' + esc(type) + ' board fee" value="' + esc(fee == null ? '' : fee) + '" inputmode="numeric"><button data-do="setfee" data-type="' + type + '">Set</button></div>';
      });
      out += '</section>';
    }
    if (b.steward || b.staff) {
      out += '<section class="panel-section" data-board-section="move"><h3>Move the board</h3><p>Stand where the board belongs. Q or E turns it, Shift turns by one degree.</p>' +
        '<div class="line"><button data-do="rotate" data-angle="-15">Q</button><output id="' + ID + '-angle">' + boardRotation + '°</output><button data-do="rotate" data-angle="15">E</button></div>' +
        (b.staff ? '<label>Reason<input id="' + ID + '-move-reason" aria-label="Reason for moving the board" maxlength="200"></label>' : '') +
        '<button data-do="moveboard" class="go">Place board here</button></section>';
    }
    put(body, out);
    filterPapers(); showBoardSection(); updateExpiries();
    var payBox = document.getElementById(ID + '-pay');
    var destBox = document.getElementById(ID + '-dest');
    var haulBox = document.getElementById(ID + '-haul');
    if (payBox) payBox.value = submissionDrafts.haul.values.pay;
    if (destBox) {
      destBox.value = submissionDrafts.haul.values.dest || String((b.dests && b.dests[0] && b.dests[0].hold) || '');
      submissionDrafts.haul.values.dest = destBox.value;
    }
    if (haulBox) haulBox.value = submissionDrafts.haul.values.haul;
    var toBox = document.getElementById(ID + '-to');
    var letterBox = document.getElementById(ID + '-letter');
    if (toBox) {
      toBox.value = submissionDrafts.letter.values.to;
      // A friend no longer on the list leaves the pick empty, and the draft says so.
      if (toBox.selectedIndex < 0) toBox.selectedIndex = 0;
      submissionDrafts.letter.values.to = String(toBox.value || '');
    }
    if (letterBox) letterBox.value = submissionDrafts.letter.values.letter;
    Object.keys(submissionDrafts.parcel.values).forEach(function (id) {
      var box = document.getElementById(ID + '-' + id);
      if (!box) return;
      if (id !== 'p-item' || submissionDrafts.parcel.values[id]) box.value = submissionDrafts.parcel.values[id];
      // An item no longer in the pack leaves the first one picked, and the draft says so.
      if ((id === 'p-item' || id === 'p-to') && box.selectedIndex < 0 && box.options.length) box.selectedIndex = 0;
      submissionDrafts.parcel.values[id] = String(box.value || '');
    });
    wire(body);
  }

  function filterPapers() {
    if (!root) return;
    var query = boardFilter.toLowerCase().trim();
    Array.prototype.forEach.call(root.querySelectorAll('[data-search-paper]'), function (paper) {
      paper.hidden = paper.getAttribute('data-search-paper').toLowerCase().indexOf(query) < 0;
    });
  }
  function showBoardSection() {
    Array.prototype.forEach.call(root.querySelectorAll('[data-board-section]'), function (section) {
      section.hidden = section.getAttribute('data-board-section') !== boardSection;
    });
  }
  function updateExpiries() {
    if (!root || !shown) return;
    Array.prototype.forEach.call(root.querySelectorAll('[data-expires]'), function (label) {
      var seconds = Math.max(0, Math.ceil((Number(label.getAttribute('data-expires')) - Date.now()) / 1000));
      label.textContent = Math.floor(seconds / 86400) + ' d ' + Math.floor(seconds / 3600) % 24 + ' h ' +
        Math.floor(seconds / 60) % 60 + ' min ' + seconds % 60 + ' s left';
    });
  }
  if(typeof setInterval==='function')setInterval(updateExpiries, 1000);
  var NO_FRIENDS = 'A letter or a parcel goes to one of your friends, and you have none yet. ' +
    'Add somebody as a friend from the look prompt, and they can be written to here.';

  /*
    The pick of who a letter or a parcel is for (#4834): the server's
    letterTo, your friends by name, each sending its profile id. Two friends
    with the same name show their profile, the way the Office tab does.
  */
  function pickAddressee(id, label, list) {
    var out = '<select id="' + ID + '-' + id + '" aria-label="' + esc(label) + '">' +
      '<option value="">who it is for</option>';
    for (var i = 0; i < list.length; i++) {
      var pid = Number(list[i] && list[i].pid) || 0;
      if (!(pid > 0)) continue;
      var name = String((list[i] && list[i].name) || 'somebody');
      var twin = list.some(function (o, j) { return j !== i && String((o && o.name) || '') === name; });
      out += '<option value="' + esc(String(pid)) + '">' + esc(name + (twin ? ', profile ' + pid : '')) + '</option>';
    }
    return out + '</select>';
  }

  // In place, so what is being typed and its focus outlast the update (#4475).
  function put(host, html) {
    var b = data && data.board;
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(host, html, b && b.here ? b.hold : ''); } else { host.innerHTML = html; }
  }

  function wire(body) {
    var buttons = body.querySelectorAll('[data-do]');
    for (var k = 0; k < buttons.length; k++) { buttons[k].onclick = onDo; }
  }

  /* What a post costs, said under the form for the kind picked. */
  function costLine() {
    var fees = data && data.board && data.board.fees || { notice: 20, job: 30 };
    if (draft.kind === 'wanted') {
      return 'A wanted poster is ' + fees.job + ' gold for the board. Its written bounty is settled in play.';
    }
    if (draft.kind === 'proclamation') return 'A proclamation is posted by your court with no fee.';
    return draft.kind === 'job'
      ? 'A job is ' + fees.job + ' gold for the board, and the reward. The reward is held until you say the job is done, ' +
        'with Pay the reward on it, and then it goes to whoever took it. Taken down before anybody takes ' +
        'it, the reward comes back to you. The fee stays with the hold.'
      : 'A notice is ' + fees.notice + ' gold. The gold stays with the hold.';
  }

  /*
    MAKE A POST (#2554): the title, the body, Job or Notice, and a job's
    reward. Drawn once when it opens; picking Job or Notice changes only
    what shows, so nothing typed is lost.
  */
  function drawForm(body) {
    if (formDrawn) { showKind(); return; }
    formDrawn = true;
    body.innerHTML =
      '<h3>Make a post</h3>' +
      '<div class="line"><button data-do="kind" data-kind="notice" id="' + ID + '-k-notice">Notice</button>' +
      '<button data-do="kind" data-kind="job" id="' + ID + '-k-job">Job</button>' +
      '<button data-do="kind" data-kind="wanted" id="' + ID + '-k-wanted">Wanted</button>' +
      (data.board.court ? '<button data-do="kind" data-kind="proclamation" id="' + ID + '-k-proclamation">Proclamation</button>' : '') + '</div>' +
      '<div class="line" id="' + ID + '-durationline"><select id="' + ID + '-duration" aria-label="Proclamation duration"><option value="0">Until taken down</option><option value="7">7 days</option><option value="30">30 days</option></select></div>' +
      '<div class="line"><input id="' + ID + '-title" aria-label="Post title" maxlength="' + TITLE_CHARS + '" placeholder="the title"></div>' +
      '<div class="line"><textarea id="' + ID + '-text" aria-label="Post text" maxlength="' + BODY_CHARS +
      '" placeholder="what it says"></textarea></div>' +
      '<div class="line" id="' + ID + '-rewardline"><input class="pay" id="' + ID +
      '-reward" aria-label="Job reward in gold" placeholder="reward"><span class="note">gold, for whoever does the job</span></div>' +
      '<div class="note">The title is up to ' + TITLE_CHARS + ' characters and what it says up to ' +
      BODY_CHARS + '.</div>' +
      '<div class="note" id="' + ID + '-cost"></div>' +
      '<div class="said" id="' + ID + '-said"></div>' +
      '<div class="line" style="justify-content:flex-end;margin-top:12px">' +
      '<button data-do="back">Back</button><button class="go" data-do="send">Post it</button></div>';
    var boxes = [['-title', 'title'], ['-text', 'body'], ['-reward', 'reward']];
    for (var i = 0; i < boxes.length; i++) {
      var el = document.getElementById(ID + boxes[i][0]);
      if (!el) { continue; }
      el.value = draft[boxes[i][1]];
      el.addEventListener('input', keep(boxes[i][1]));
    }
    var duration = document.getElementById(ID + '-duration');
    if (duration) { duration.value = String(proclamationDays); duration.onchange = function () { proclamationDays = Number(this.value); }; }
    wire(body);
    showKind();
  }

  function keep(name) {
    return function () { draft[name] = String(this.value || ''); };
  }

  function showKind() {
    var isJob = draft.kind === 'job';
    var isWanted = draft.kind === 'wanted';
    var n = document.getElementById(ID + '-k-notice');
    var j = document.getElementById(ID + '-k-job');
    var w = document.getElementById(ID + '-k-wanted');
    var isProclamation = draft.kind === 'proclamation';
    if (n) { n.className = (isJob || isWanted || isProclamation) ? '' : 'go'; }
    var p = document.getElementById(ID + '-k-proclamation');
    if (p) p.className = isProclamation ? 'go' : '';
    var duration = document.getElementById(ID + '-durationline');
    if (duration) duration.style.display = isProclamation ? '' : 'none';
    if (j) { j.className = isJob ? 'go' : ''; }
    if (w) { w.className = isWanted ? 'go' : ''; }
    var line = document.getElementById(ID + '-rewardline');
    if (line) { line.style.display = (isJob || isWanted) ? '' : 'none'; }
    var cost = document.getElementById(ID + '-cost');
    if (cost) { cost.textContent = costLine(); }
    var told = document.getElementById(ID + '-said');
    if (told) { told.textContent = said; }
  }

  function say(line) {
    said = line;
    showKind();
  }

  /*
    The page says what is missing before anything is sent, so nobody waits
    on the server for an empty title. The server checks every one of these
    again and refuses before any gold is taken.
  */
  function send() {
    var b = data && data.board;
    if (!b || !b.here) { return; }
    var title = draft.title;
    var text = draft.body;
    if (!title.trim()) { say('Give it a title.'); return; }
    if (title.length > TITLE_CHARS) { say('A title is up to ' + TITLE_CHARS + ' characters.'); return; }
    if (!text.trim()) { say('Write what it says.'); return; }
    if (text.length > BODY_CHARS) { say('What it says is up to ' + BODY_CHARS + ' characters.'); return; }
    var rewardValue = 0;
    if (draft.kind === 'job' || draft.kind === 'wanted') {
      var reward = draft.reward.trim();
      if (!/^\d+$/.test(reward) || !(Number(reward) > 0)) {
        say(draft.kind === 'wanted' ? 'A bounty is a whole number of gold, above nothing.'
                                    : 'A job\'s reward is a whole number of gold, above nothing.');
        return;
      }
      rewardValue = Number(reward);
    }
    var line = '/board-post-v1 ' + JSON.stringify([draft.kind, rewardValue, title, text, b.hold]);
    if (draft.kind === 'proclamation') line = '/board-post-v1 ' + JSON.stringify([draft.kind, 0, title, text, b.hold, proclamationDays]);
    pending = {hold:b.hold,title:title,body:text,kind:draft.kind,reward:rewardValue,top:topN(b)};
    say('Putting it up. If it cannot go up, the chat says why.');
    net(line);
  }

  function onDo() {
    var verb = this.getAttribute('data-do');
    var n = this.getAttribute('data-n');
    if (verb === 'compose') { composing = true; said = ''; draw(); return; }
    if (verb === 'close') { close(); return; }
    if (verb === 'back') { composing = false; pending = null; said = ''; draw(); return; }
    if (verb === 'kind') {
      var picked = this.getAttribute('data-kind');
      draft.kind = picked === 'job' || picked === 'wanted' || picked === 'proclamation' ? picked : 'notice';
      showKind();
      return;
    }
    if (verb === 'send') { send(); return; }
    var currentBoard = data && data.board;
    if (verb === 'setfee' && currentBoard && currentBoard.steward) {
      var type = this.getAttribute('data-type');
      var fee = field(ID + '-fee-' + type);
      if (/^\d+$/.test(fee)) net('/board fees ' + currentBoard.hold + ' ' + type + ' ' + fee);
      return;
    }
    if (verb === 'rotate') { rotateBoard(Number(this.getAttribute('data-angle'))); return; }
    if (verb === 'moveboard' && currentBoard && (currentBoard.steward || currentBoard.staff)) {
      var reason = field(ID + '-move-reason');
      if (currentBoard.staff && !reason) { actionStatus('Give a reason to move the board.'); return; }
      net('/board move ' + currentBoard.hold + ' ' + boardRotation + ' ' + reason);
      close();
      return;
    }
    if (verb === 'open') {
      var key = this.getAttribute('data-key');
      if (key) { opened[key] = !opened[key]; draw(); }
      return;
    }
    if (verb === 'letter') {
      if (!shown || !root.contains(this)) return;
      clearBoardFieldError();
      var to = document.getElementById(ID + '-to').value;
      var words = document.getElementById(ID + '-letter').value;
      if (!needBoardField('to', to.trim(), 'Pick which friend the letter is for.', 'letter-reason') ||
          !needBoardField('letter', words.trim(), 'Write what the letter says.', 'letter-reason')) return;
      try { encodeURIComponent(words); }
      catch (eLetter) { showBoardReason('letter-reason', 'That letter contains invalid text. Nothing was sent; keep your draft.'); return; }
      sendSubmission('letter', [to, words]);
      return;
    }
    if (verb === 'haul') {
      if (!shown || !root.contains(this)) return;
      clearBoardFieldError();
      var pay = field(ID + '-pay').replace(/[^0-9]/g, '');
      var dest = field(ID + '-dest');
      var what = field(ID + '-haul');
      if (!needBoardField('pay', pay, 'Enter the haul pay in gold.', 'haul-reason') ||
          !needBoardField('dest', dest, 'Choose the haul destination.', 'haul-reason') ||
          !needBoardField('haul', what, 'Say what the haul carries.', 'haul-reason')) return;
      sendSubmission('haul', [pay, dest, what]);
      return;
    }
    if (verb === 'parcel') {
      if (!shown || !root.contains(this)) return;
      clearBoardFieldError();
      var pto = document.getElementById(ID + '-p-to').value;
      var pwords = document.getElementById(ID + '-p-letter').value;
      var item = field(ID + '-p-item').split(':');
      var pcount = field(ID + '-p-count').replace(/[^0-9]/g, '') || '1';
      var ppay = field(ID + '-p-pay').replace(/[^0-9]/g, '');
      if (!needBoardField('p-to', pto.trim(), 'Pick which friend the parcel is for.', 'parcel-reason') ||
          !needBoardField('p-item', item.length === 2 ? item[0] : '', 'Pick what goes in the parcel.', 'parcel-reason') ||
          !needBoardField('p-letter', pwords.trim(), 'Write a letter to go with it.', 'parcel-reason') ||
          !needBoardField('p-pay', ppay, 'Enter the courier pay in gold.', 'parcel-reason')) return;
      try { encodeURIComponent(pwords); }
      catch (eParcel) { showBoardReason('parcel-reason', 'That parcel contains invalid text. Nothing was sent; keep your draft.'); return; }
      sendSubmission('parcel', [pto, pwords, ppay, item[0], item[1], pcount]);
      return;
    }
    if (verb === 'done' && n) {
      var from = this.getAttribute('data-from');
      if (from) { net('/haul done ' + from + ' ' + n); }
      return;
    }
    if (verb === 'take' && n) { net('/take ' + n); return; }
    if (verb === 'paid' && n) { net('/job done ' + n); return; }
    if (verb === 'unpin' && n) { confirmTakedown(this, n); return; }
    if (verb === 'drop' && n) { net('/dropjob ' + n); return; }
    if (verb === 'submit') {
      var id = this.getAttribute('data-id');
      if (id) { net('/book submit ' + id); }
    }
  }

  function open() {
    build();
    if (shown) { draw(); return; }
    shown = true;
    root.className = 'on';
    formDrawn = false;
    draw();
    if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2'));
    tell('opened');
  }

  function resetTakedown() {
    if (takedownArm) {
      takedownArm.button.textContent = takedownArm.text;
      takedownArm.button.removeAttribute('data-confirm');
    }
    takedownArm = null;
    if (takedownTimer) clearTimeout(takedownTimer);
    takedownTimer = 0;
  }

  function actionStatus(text) {
    var el = root.querySelector('#' + ID + '-action-status');
    if (el) el.textContent = text;
  }

  function takedownTarget(n) {
    var b = data && data.board;
    if (!data || !Number.isSafeInteger(data.me) || data.me <= 0 || !b || !b.here || typeof b.hold !== 'string') return null;
    var wall = b.wall || [];
    for (var i = 0; i < wall.length; i++) {
      var row = wall[i];
      if (String(row.n) !== n) continue;
      if (!Number.isSafeInteger(row.n) || row.n <= 0 || !Number.isSafeInteger(row.at) || row.at < 0 ||
          !(row.wanted ? (b.steward || b.staff || b.guard) : ((row.mine && !(row.job && row.taken)) || b.steward || b.staff || b.guard))) return null;
      return { me: data.me, hold: b.hold, here: b.here, guard: !!b.guard, steward: !!b.steward, row: row,
        line: '/board-unpin-v1 ' + JSON.stringify([b.hold, row.n, row.at]),
        words: (row.letter ? 'letter #' + row.n : row.haul ? 'haul #' + row.n : '"' + row.title + '"') + ' from ' + (b.where || b.hold) };
    }
    return null;
  }

  function confirmTakedown(button, n) {
    if (!shown || !root.contains(button)) return;
    var target = takedownTarget(n);
    if (!target) { resetTakedown(); actionStatus('That post is unavailable. Review the current board.'); return; }
    var snapshot = JSON.stringify(target);
    var again = takedownArm && takedownArm.button === button && takedownArm.snapshot === snapshot && Date.now() < takedownArm.until;
    resetTakedown(); actionStatus('');
    if (again) {
      var uncertain = 'Delivery not confirmed. Check the current board before trying again.';
      try { if (window.thornswoodNet && window.thornswoodNet.say && window.thornswoodNet.say(target.line) === true) return; }
      catch (e) { actionStatus(uncertain); return; }
      actionStatus(uncertain);
      return;
    }
    var armed = { button: button, text: button.textContent, snapshot: snapshot, until: Date.now() + 5000 };
    takedownArm = armed; button.setAttribute('data-confirm', ''); button.textContent = 'Press again to take down ' + target.words;
    takedownTimer = setTimeout(function () { if (takedownArm === armed) resetTakedown(); }, 5000);
  }

  function close() {
    if (!shown) { return; }
    resetTakedown(); takedownHeld = '';
    clearBoardFieldError();
    shown = false;
    if (root) { root.className = ''; }
    tell('closed');
  }

  function rotateBoard(delta) {
    boardRotation = ((boardRotation + delta) % 360 + 360) % 360;
    var dial = document.getElementById(ID + '-angle');
    if (dial) dial.textContent = boardRotation + '°';
  }
  document.addEventListener('keydown', function (ev) {
    if (!shown) { return; }
    if (boardSection === 'move' && !composing && !/INPUT|TEXTAREA|SELECT/.test(ev.target.tagName || '') && /^[qe]$/i.test(ev.key)) {
      ev.preventDefault(); rotateBoard((ev.key.toLowerCase() === 'q' ? -1 : 1) * (ev.shiftKey ? 1 : 15)); return;
    }
    if (ev.key === 'Escape') {
      ev.preventDefault(); if (ev.repeat) return;
      if (takedownArm) resetTakedown(); else close();
    }
  });

  var foot = null;
  function wireFoot() {
    build();
    if (foot) { return; }
    foot = root.querySelector('.foot');
    if (!foot) { return; }
    var make = root.querySelector('.make');
    var shut = root.querySelector('.shut');
    if (make) { make.onclick = onDo; }
    Array.prototype.forEach.call(foot.querySelectorAll('[data-section]'), function (button) {
      button.onclick = function () {
        composing = false;
        boardSection = this.getAttribute('data-section');
        draw();
        var section = root.querySelector('[data-board-section="' + boardSection + '"]');
        if (section) section.scrollIntoView({block:'nearest'});
      };
    });
    if (shut) { shut.onclick = function () { close(); }; }
  }

  window.thornswoodBoard = {
    open: function () { wireFoot(); open(); },
    close: close,
    toggle: function () { if (shown) { close(); } else { open(); } },
    isOpen: function () { return shown; },
    setData: function (d) {
      rememberSubmissions();
      data = d || null;
      acceptSubmissionResults(data);
      var b = data && data.board;
      if (b && isFinite(Number(b.x)) && isFinite(Number(b.y)) && isFinite(Number(b.z))) {
        tell('near ' + String(b.hold || 'board') + ' ' + Number(b.x) + ' ' + Number(b.y) + ' ' + Number(b.z));
      } else {
        tell('near none');
      }
      wireFoot();
      if (shown) { draw(); }
    }
  };

  tell('ready');
})();
