'use strict';
/*
  The notice board, opened by clicking it while you are standing at it.

  THE CONTRACT with thornswood-front.js, the same shape the party panel uses:

    window.thornswoodBoard = { open, close, toggle, isOpen, setData }
    page -> plugin  'board:ready' | 'board:opened' | 'board:closed'
                    'board:near x y z here'

  Everything this panel DOES it does by sending the ordinary lines, through
  window.thornswoodNet.say. There is no second protocol, and nobody is told
  to type one (Patrick, 4 Oct: no chat commands for anything people do).
    /board-post-v1    a notice, a job, a bounty or a proclamation (#4771)
    /board-submit-v1  a letter, a parcel or a haul, with a private result
                      saved beside the post (#6869)
    /take /dropjob /job done /board-unpin-v1 /haul done    on a paper
    /board fees /board move /board reopen /book pin        by office

  setData never opens the panel. E on the board does: the server answers it
  (#2516) on thornswoodBoardOpen, which calls open(). A later setData redraws
  what is already open, and the plugin closes it once you walk away.

  THE LOOK is the approved drawing: the papers on their planks, and beside them
  one button for each thing this person may do here, under the office that lets
  them. A paper opens by itself with what can be done with it, so the board is
  papers and nothing else. Everything else is a sheet laid over it, one at a
  time: `sheet` names it. The sheets, the buttons and the tables are the kit's
  (thornswood-kit.js); the papers are this file's.
*/
(function () {
  if (window.thornswoodBoard) { return; }

  var K = window.thornswoodKit;
  var esc = K.esc;
  var ID = 'ts-board';
  var TITLE_CHARS = 60;
  var BODY_CHARS = 600;
  var LETTER_CHARS = 600;
  var FEES = [['notice', 'Notice'], ['job', 'Job'], ['letter', 'Letter'], ['parcel', 'Parcel'], ['haul', 'Haul']];
  var data = null;
  var shown = false;
  var root = null;
  var sheet = '';          // the sheet laid over the board, or ''
  var reading = '';        // the paper being read, 'w' and its number, or 'p' and its place
  var takingDown = false;  // Take down a paper is on: a paper opens only to come down
  var jobsTab = 'took';
  var jobOpen = {};
  var pricesOf = '';
  var query = '';
  var rotation = 0;
  var takedownArm = null, takedownTimer = 0, takedownHeld = '';
  var boardFieldError = null;
  var submissionDrafts = {
    letter: { revision: 0, values: { to: '', letter: '' } },
    haul: { revision: 0, values: { pay: '', dest: '', haul: '', 'h-for': '' } },
    parcel: { revision: 0, values: { 'p-to': '', 'p-item': '', 'p-count': '', 'p-letter': '', 'p-pay': '' } }
  };
  var submissions = [], submissionOwner = null, submissionHold = null, submissionContext = 0;
  var submissionSaid = '', olderUnconfirmed = false;

  /*
    WHAT IS BEING WRITTEN, a draft for each sheet that pins a paper. It is
    kept here as it is typed, so a redraw, a walk away or Back loses nothing.
    `pending` is the paper just sent and the newest number on the board at that
    moment; it is up once a paper of yours with those words and a higher number
    is on the board, and then its sheet closes. A refusal is answered in the
    chat and the draft stays to be fixed.
  */
  var drafts = {
    note: { kind: 'notice', title: '', body: '', reward: '' },
    wanted: { kind: 'wanted', title: '', body: '', reward: '', alive: '' },
    biz: { kind: 'job', title: '', body: '', reward: '', id: '' },
    law: { kind: 'proclamation', title: '', body: '', reward: '', days: '0' }
  };
  var pending = null;
  var said = '';
  var FACE = '<svg viewBox="0 0 92 92" aria-hidden="true"><path fill="#765b30" fill-opacity=".65" d="M46 17c-10 0-16 8-16 18 0 8 3 14 7 17l-1 7c-11 3-20 10-22 33h64c-2-23-11-30-22-33l-1-7c4-3 7-9 7-17 0-10-6-18-16-18z"/></svg>';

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

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function day(at) {
    var d = new Date(Number(at));
    return Number(at) > 0 ? d.getDate() + ' ' + MONTHS[d.getMonth()] : '';
  }
  /* When a post went up, on this machine's clock: 6:43 PM, 15 Oct. */
  function when(at) {
    if (!(Number(at) > 0)) { return ''; }
    var d = new Date(Number(at)), h = d.getHours(), m = d.getMinutes();
    return (h % 12 || 12) + ':' + (m < 10 ? '0' : '') + m + (h < 12 ? ' AM, ' : ' PM, ') + day(at);
  }

  /*
    THE PAPERS. Each is its picture on .surface, under the words, so the torn
    edge is cut out of the picture and never out of a word. Text on paper is
    dark on light; nothing else in the panel is.
  */
  function surface(kind, light, picture, edge, inset) {
    return '#' + ID + ' .paper.' + kind + ' .surface{background-image:' + light + 'url(thornswood-board-' + picture + '.webp)' +
      (edge ? ';clip-path:polygon(' + edge + ')' : '') + (inset ? ';box-shadow:' + inset : '') + '}';
  }
  var RULES = [
    ['.panel', 'flex-direction:row;gap:16px;overflow:visible'],
    ['.wood', 'flex:1;display:flex;flex-direction:column;padding:14px;border-radius:calc(var(--round) + 4px) 3px 3px calc(var(--round) + 4px);background:#302216 url(thornswood-board-wood.webp) center/cover;' +
      'box-shadow:0 24px 60px rgba(0,0,0,.7),inset 0 0 0 1px rgba(0,0,0,.6)'],
    ['.ph', 'min-height:0;padding:2px 4px 12px;border-bottom:2px solid rgba(0,0,0,.45)'],
    ['h2', 'font-variant:small-caps;letter-spacing:.1em;text-shadow:0 1px 0 #000'],
    ['.ph .in', 'width:200px;background-color:rgba(0,0,0,.5)'],
    ['.planks', 'flex:1;min-height:0;overflow:auto;padding:22px 16px 26px;background:rgba(20,12,6,.3)'],
    // As many notes across, and each as large, as fill the wood: spread() says how many.
    ['.papers', 'columns:195px;column-gap:20px;--note:1'],
    ['.none', 'color:var(--bright);font:italic var(--size)/1.5 var(--head)'],
    ['.rail', 'width:226px;flex:none;display:flex;flex-direction:column;gap:7px;padding:26px 24px 24px 0;overflow:auto'],
    ['.rail>*', 'flex:none'],
    ['.rail .btn', 'justify-content:flex-start;min-height:36px;white-space:normal;text-align:left'],
    ['.rail .lbl', 'margin-top:8px'],
    ['.rail em', 'font-style:normal;margin-left:auto;background:#7a2c1e;color:#f1e3c8;border-radius:999px;padding:0 7px;font-size:12px;font-weight:700'],
    ['.paper', 'position:relative;display:inline-block;box-sizing:border-box;width:100%;max-width:calc(400px*var(--note));margin:0 0 20px;padding:calc(22px*var(--note)) calc(15px*var(--note)) calc(14px*var(--note));break-inside:avoid;isolation:isolate;cursor:pointer;' +
      'color:#2e251a;font:calc(max(12px,var(--size) - 1px)*var(--note))/1.42 Georgia,"Palatino Linotype",serif;overflow-wrap:anywhere;transform:rotate(-.8deg);' +
      'filter:drop-shadow(2px 4px 3px rgba(16,10,6,.66)) drop-shadow(2px 7px 7px rgba(20,11,7,.33))'],
    ['.paper:nth-child(3n)', 'transform:rotate(1deg)'],
    ['.paper:nth-child(3n+1)', 'transform:rotate(-1.2deg)'],
    ['.paper:hover', 'filter:drop-shadow(2px 4px 3px rgba(16,10,6,.66)) brightness(1.06)'],
    ['.paper:focus-visible', 'outline:2px solid #f5dca7;outline-offset:3px'],
    ['.paper.old', 'filter:drop-shadow(2px 4px 3px rgba(16,10,6,.66)) brightness(.9) saturate(.7)'],
    ['.down .paper:hover', 'outline:2px solid #d9694f;outline-offset:3px'],
    ['.paper::before', 'content:"";position:absolute;top:7px;left:50%;width:7px;height:7px;margin-left:-3px;border-radius:50%;' +
      'background:radial-gradient(circle at 32% 25%,#8d8878 5%,#524b40 38%,#302921 80%);box-shadow:1px 2px 2px rgba(54,45,27,.6);border:1px solid #42372a'],
    ['.paper .surface', 'position:absolute;inset:0;z-index:-1;pointer-events:none;background-size:100% 100%'],
    ['.paper h4', 'margin:0 0 6px;font:bold calc((var(--size) + 1px)*var(--note))/1.25 Georgia,"Palatino Linotype",serif;color:#2a2118'],
    ['.paper .copy', 'margin:0;white-space:pre-wrap;display:-webkit-box;-webkit-line-clamp:8;-webkit-box-orient:vertical;overflow:hidden'],
    ['.paper .pay', 'margin-top:7px;font-weight:bold;color:#483317'],
    ['.paper .by', 'margin-top:8px;font-style:italic;font-size:max(12px,calc((var(--size) - 2.5px)*var(--note)));color:#574531'],
    ['.paper .age', 'margin-top:4px;font:max(12px,calc((var(--size) - 3px)*var(--note)))/1.4 var(--font);color:#57472f'],
    ['.paper .stamp', 'display:table;margin:4px 0 0 auto;transform:rotate(-7deg);color:#78382e;border:1px solid rgba(120,56,46,.6);padding:1px 5px;font:bold max(12px,calc((var(--size) - 3px)*var(--note))) Georgia,serif;letter-spacing:.14em'],
    ['.paper.wanted', 'text-align:center'],
    ['.paper.wanted h4', 'font-size:calc((var(--size) + 8px)*var(--note));letter-spacing:.14em;color:#472b1f'],
    ['.paper.wanted svg', 'display:block;width:calc(84px*var(--note));height:calc(84px*var(--note));margin:2px auto 4px'],
    ['.paper.wanted .who', 'font-style:italic'],
    ['.paper.law .seal', 'display:block;width:27px;height:27px;margin:10px auto 0;border-radius:45% 52% 46% 49%;border:1px solid #59251b;' +
      'background:radial-gradient(circle at 37% 28%,#a44b38,#833c2b 60%,#512419);box-shadow:1px 2px 3px rgba(85,49,24,.53),inset 0 0 0 3px #974735'],
    ['.paper table', 'font-size:max(12px,calc((var(--size) - 2px)*var(--note)))'],
    ['.paper th', 'white-space:nowrap;color:#57472f;border-color:rgba(156,137,103,.5);padding:0 0 3px;letter-spacing:0;text-transform:none'],
    ['.paper td', 'padding:2px 0;border:0'],
    ['.paper .r', 'padding-left:8px'],
    // The veil goes past the box, whose own back is the board and not a panel, to every edge of the widest screen.
    ['.over', 'inset:-100vmax'],
    ['.ring', 'max-height:calc(var(--sh,100vh) - 100px)'],
    ['.sheet', 'width:620px'],
    ['.sheet th', 'white-space:nowrap'],
    ['.sheet td .row', 'flex-wrap:nowrap'],
    // The paper being read: the same sheet of paper, larger and straight.
    ['.sheet .paper', 'cursor:default;max-width:none;margin:0;transform:none;--note:1;font-size:var(--size);line-height:1.55;padding:26px 22px 18px'],
    ['.sheet .paper:hover', 'filter:none'],
    ['.sheet .paper .copy', 'display:block;overflow:visible'],
    ['.sheet .paper h4', 'font-size:calc(var(--size) + 4px)'],
    ['.sheet textarea.in', 'min-height:150px;resize:none'],
    ['.sheet .in.full', 'width:100%'],
    ['.dial', 'width:90px;height:90px;border-radius:50%;border:2px solid var(--accline);position:relative;flex:none'],
    ['.dial i', 'position:absolute;left:50%;top:6px;width:3px;height:38px;margin-left:-1.5px;background:var(--acc);transform-origin:50% 39px'],
    ['.kc', 'display:inline-block;min-width:20px;padding:0 5px;border:1px solid var(--accline);border-radius:4px;font-size:12px;line-height:18px'],
    ['.words', 'white-space:pre-wrap;color:var(--muted)'],
    ['.status', 'position:absolute;z-index:4;left:50%;bottom:16px;transform:translateX(-50%);max-width:640px;background:var(--sheet)']
  ];
  var CSS = K.css(ID, 1180) + '\n' + RULES.map(function (r) { return '#' + ID + ' ' + r[0] + '{' + r[1] + '}'; }).concat([
    surface('notice', 'linear-gradient(165deg,rgba(255,245,216,.18),transparent 13%,transparent 42%,rgba(139,99,58,.11) 43%,rgba(255,242,214,.3) 44%,transparent 49%),', 'notice',
      '0 3%,9% 1%,25% 2%,42% 0,60% 1%,77% .5%,96% 2%,99% 6%,98% 25%,100% 46%,98% 66%,100% 90%,97% 98%,82% 97%,62% 99%,43% 98%,24% 100%,3% 97%,0 89%,1% 72%,0 49%,1% 25%'),
    surface('job', 'linear-gradient(168deg,rgba(255,242,211,.27),transparent 15%,transparent 47%,rgba(119,81,43,.14) 48%,rgba(255,237,193,.24) 49%,transparent 54%),', 'job',
      '1% 1%,20% 0,38% 1%,57% 0,79% 1%,99% 0,100% 16%,98% 43%,100% 65%,99% 98%,88% 99%,72% 98%,52% 100%,27% 99%,0 97%,1% 75%,0 51%,2% 27%'),
    surface('law', 'linear-gradient(174deg,rgba(255,249,225,.25),transparent 32%,rgba(126,89,50,.1) 33%,rgba(255,242,206,.16) 34%,transparent 39%),', 'vellum',
      '1% 0,28% 1%,56% 0,82% 1%,99% 0,100% 23%,99% 58%,100% 86%,98% 99%,74% 98%,47% 100%,18% 99%,1% 98%,0 80%,1% 45%,0 21%', 'inset 0 0 0 4px #ddc89c,inset 0 0 0 5px rgba(159,130,84,.67)'),
    surface('wanted', 'linear-gradient(163deg,rgba(255,242,198,.18),transparent 18%,transparent 41%,rgba(120,82,49,.14) 42%,rgba(255,235,193,.38) 43%,transparent 49%),', 'wanted',
      '1% 1%,21% 0,42% 1%,63% 0,80% 1%,99% 0,100% 15%,99% 34%,100% 56%,99% 80%,98% 98%,84% 99%,67% 98%,46% 100%,23% 99%,1% 98%,0 81%,1% 61%,0 38%,1% 19%', 'inset 0 0 0 4px #d4a965,inset 0 0 0 5px #795435'),
    surface('haul', '', 'ledger', '', 'inset 5px 0 rgba(135,113,87,.63)'),
    surface('prices', '', 'vellum', '1% 0,25% 1%,50% 0,77% 1%,100% 0,99% 24%,100% 50%,99% 73%,100% 98%,77% 99%,51% 98%,25% 100%,0 99%,1% 72%,0 48%,1% 23%')
  ]).join('\n');

  function build() {
    if (root) { return; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    root.innerHTML = '<div class="panel"><div class="wood"><div class="ph"><h2 id="' + ID + '-hold">Notice Board</h2><span class="sp"></span>' +
      '<input class="in board-search" id="' + ID + '-find" aria-label="Find on every paper" placeholder="Find on every paper"></div>' +
      '<div class="planks body" id="' + ID + '-wall"></div></div>' +
      '<div class="rail foot" id="' + ID + '-rail"></div><div id="' + ID + '-over"></div>' +
      '<div class="said status action-status" id="' + ID + '-action-status" role="status" aria-live="polite" hidden></div></div>';
    document.body.appendChild(root);
    if (window.ResizeObserver) { new window.ResizeObserver(spread).observe(part('wall')); }
    part('find').oninput = function () { query = String(this.value || ''); filterPapers(); };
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
      if (b && b.getAttribute && b.getAttribute('data-read')) { ev.preventDefault(); if (!ev.repeat) { b.click(); } return; }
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
    K.live(root);
  }

  function part(id) { return root.querySelector('#' + ID + '-' + id); }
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
      draft.revision++;
      Object.keys(draft.values).forEach(function (id) {
        var box = root && root.querySelector('#' + ID + '-' + id);
        if (box && root.contains(box)) box.value = draft.values[id];
      });
      if (sheet === sent.kind) { sheet = ''; }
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
    field.setCustomValidity(reason); field.focus();
    return false;
  }

  /* The newest number on the wall: what a post sent now will be above. */
  function topN(b) {
    return ((b && b.wall) || []).reduce(function (top, row) { return Math.max(top, Number(row.n) || 0); }, 0);
  }

  /*
    The paper just sent is up: the whole of it, not only a newer paper with
    the same title, and only while its draft is still what was sent. An older
    paper must not take away what is being written now.
  */
  function isUp(b) {
    var d = pending && drafts[pending.sheet];
    if (!d || pending.hold !== b.hold || d.title !== pending.title || d.body !== pending.body || d.kind !== pending.kind ||
        (isPaid(d.kind) && Number(d.reward) !== pending.reward)) { return false; }
    return (b.wall || []).some(function (r) {
      return (r.mine || (r.office && pending.kind === 'proclamation')) && plain(r) && r.title === pending.title && r.text === pending.body &&
        !!r.job === isPaid(pending.kind) && !!r.wanted === (pending.kind === 'wanted') &&
        (!r.job || Number(r.reward) === pending.reward) && Number(r.n) > pending.top;
    });
  }
  function isPaid(kind) { return kind === 'job' || kind === 'wanted'; }

  /* A notice or a job (#2554); a letter and a haul are other papers. */
  function plain(row) { return !row.letter && !row.haul; }

  /* A court's own paper is the court's, the Steward's and staff's; any other also a Guard's, and its poster's until somebody has taken it. */
  function mayDown(b, row) {
    if (b.steward || b.staff) { return true; }
    if (row.office) { return !!b.court; }
    return !!b.guard || (!row.wanted && !!row.mine && !(row.job && row.taken));
  }
  function maySettle(b, row) {
    return !!row.wanted && !!row.taken && !row.held && !row.mine && !!(b.bountyGuard || (row.writtenBounty && (b.steward || b.staff)));
  }
  function mayTake(b, row) { return !!row.job && !row.taken && !row.mine && (!row.haul || !!b.company); }

  function btn(words, attrs, look) { return '<button type="button" class="btn' + (look ? ' ' + look : '') + '" ' + attrs + '>' + (/</.test(words) ? words : window.thornswoodTheme.title(words)) + '</button>'; }
  function doing(verb, words, look, n) { return btn(words, 'data-do="' + verb + '"' + (n == null ? '' : ' data-n="' + esc(n) + '"'), look); }
  function coins(n) { return (Math.floor(Number(n)) || 0).toLocaleString('en-US') + ' gold'; }

  function headingOf(row) {
    return row.wanted ? 'WANTED' : row.haul ? 'Haul to ' + (row.dest || 'another hold') : row.title || (row.parcel ? 'Parcel' : row.letter ? 'Letter' : 'Notice');
  }
  function kindOf(row) { return row.wanted ? 'wanted' : row.office ? 'law' : row.haul ? 'haul' : row.job ? 'job' : 'notice'; }
  function isOld(row) { return row.at > 0 && !row.office && Date.now() - row.at > 14 * 86400000; }

  function paperOf(row, whole) {
    var pay = row.haul ? row.pay : row.reward;
    return '<span class="surface" aria-hidden="true"></span><h4>' + esc(headingOf(row)) + '</h4>' +
      (row.wanted ? FACE + '<div class="who">' + esc(row.title) + '</div>' : '') +
      '<p class="copy">' + esc(row.haul ? row.goods : row.text) + '</p>' +
      (pay > 0 ? '<div class="pay">' + coins(pay) + (row.alive ? ', alive' : '') + '</div>' : '') +
      '<div class="by">' + esc([row.name, whole ? when(row.at) : day(row.at)].filter(Boolean).join(', ')) + (row.mine ? ' (you)' : '') + '</div>' +
      (row.office ? '<div class="age">' + (row.expiresAt ? K.until(row.expiresAt - Date.now(), 'dhms') + ' left' : 'Until taken down') + '</div>' : '') +
      (isOld(row) ? '<div class="age">Over 14 days up</div>' : '') +
      (row.taken && row.held ? '<div class="age">Taken by you</div>' : row.taken && row.taken !== 'Taken' ? '<div class="age">Taken by ' + esc(row.taken) + '</div>' : '') +
      (row.office ? '<span class="seal" aria-hidden="true"></span>' : '') + (row.taken ? '<span class="stamp">TAKEN</span>' : '');
  }
  function priceOf(list) {
    return '<span class="surface" aria-hidden="true"></span><h4>' + esc(list.name) + '</h4>' +
      '<table><thead><tr><th>Item</th><th class="r">Buys</th><th class="r">Sells</th></tr></thead><tbody>' + (list.prices || []).map(function (p) {
        return '<tr><td>' + esc(p.name) + '</td><td class="r">' + esc(p.buy == null ? '' : p.buy) + '</td><td class="r">' + esc(p.sell == null ? '' : p.sell) + '</td></tr>';
      }).join('') + '</tbody></table>' + (list.at ? '<div class="by">' + esc(day(list.at)) + '</div>' : '');
  }
  function tiersOf(t) {
    var last = t[t.length - 1];
    return t.length > 1 && last - t[0] === t.length - 1 ? t[0] + ' to ' + last : t.join(', ');
  }
  /* Trouble in the hold: the dungeons that are active there now. Nobody pinned it, so nobody takes it down. */
  function troubleOf(rows, whole) {
    return '<span class="surface" aria-hidden="true"></span><h4>Trouble in the hold</h4><table><thead><tr><th>Place</th><th class="r">Tiers</th></tr></thead><tbody>' +
      rows.map(function (p) {
        return '<tr><td>' + esc(p.name) + (whole ? '<div class="age">' + esc(p.where.charAt(0).toUpperCase() + p.where.slice(1)) + (p.omen ? '. An omen is over it: ' + esc(p.omen) + '.' : '') + '</div>' : '') +
          '</td><td class="r">' + esc(tiersOf(p.tiers)) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }
  function paper(kind, key, search, inside, more) {
    return '<article class="paper ' + kind + (more || '') + '" tabindex="0" role="button" data-read="' + esc(key) + '" data-row-key="' + esc(key) +
      '" data-search-paper="' + esc(search) + '">' + inside + '</article>';
  }

  function wallHtml(b) {
    var wall = b.wall || [], lists = b.pricePapers || [], trouble = b.trouble || [];
    if (!wall.length && !lists.length && !trouble.length) { return '<div class="none">Nothing on it.</div>'; }
    return '<div class="papers">' + (trouble.length ? paper('notice', 't', ['Trouble in the hold'].concat(trouble.map(function (p) { return p.name; })).join(' '), troubleOf(trouble)) : '') + wall.map(function (row) {
      return paper(kindOf(row), 'w' + row.n, [headingOf(row), row.title, row.name, row.goods, row.text, row.taken].join(' '), paperOf(row), isOld(row) ? ' old' : '');
    }).join('') + lists.map(function (list, i) {
      return paper('prices', 'p' + i, [list.name].concat((list.prices || []).map(function (p) { return p.name; })).join(' '), priceOf(list));
    }).join('') + '</div>' + (Number(b.older) > 0 ? '<div class="none">' + esc(b.older) + ' older</div>' : '');
  }

  /* One button for each thing this person may do here, under the office that lets them. */
  function railHtml(b) {
    var biz = b.submit || [], open = (b.wall || []);
    function go(name, words, count) {
      return btn(window.thornswoodTheme.title(words) + (count ? ' <em>' + count + '</em>' : ''), 'data-section="' + name + '" data-focus-key="' + name + '"');
    }
    function under(words, list) { return list ? '<span class="lbl">' + esc(words) + '</span>' + list : ''; }
    var hauls = open.filter(function (r) { return r.haul && !r.taken; }).length;
    var taken = open.filter(function (r) { return maySettle(b, r); }).length;
    var road = (b.road || []).length || (b.arrivals || []).length;
    return btn('Pin a note', 'data-do="compose" data-focus-key="compose"', 'main make') +
      go('jobs', 'My jobs', (b.jobs || []).length) +
      (b.testRoom ? '' : go('letter', 'Write a letter') + go('parcel', 'Send a parcel') +
        (biz.length ? '' : go('haul', 'Ask for a haul'))) + (road && !b.company ? go('road', 'On the road', road) : '') +
      under('Guard', b.guard ? go('wanted', 'Post a bounty') : '') +
      under(biz.length === 1 ? biz[0].name : 'Your businesses', biz.length ? go('haul', 'Ask for a haul') + go('biz', 'Post a job for the business') + go('prices', 'Pin the price list') : '') +
      under((b.where || '') + ' Court', (b.court ? go('law', 'Post a proclamation') : '') + (b.steward ? go('takings', 'Board takings') + go('fees', 'Board fees') : '') +
        (b.steward ? go('move', 'Move the board') : '')) +
      under('Trading Company', b.company ? go('hauls', 'Haul requests', hauls) + go('road', 'On the road', road) : '') +
      under('Keeping order', b.guard || b.steward || b.staff ? go('bounties', 'Taken bounties', taken) +
        btn(takingDown ? 'Done taking down' : 'Take down a paper', 'data-do="downmode" data-focus-key="down"', takingDown ? 'on' : '') + (b.staff && !b.steward ? go('move', 'Move the board') : '') : '') +
      btn('Close', 'data-do="close" data-focus-key="close"', 'shut');
  }

  function heading(words) { return '<h3>' + esc(window.thornswoodTheme.title(words)) + '</h3>'; }
  function backRow(more, words) { return '<div class="row"><span class="sp"></span>' + doing('back', words || 'Back') + (more || '') + '</div>'; }
  function table(heads, rows, none) {
    return rows.length ? '<table><thead><tr>' + heads.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table>' :
      '<div class="dim">' + none + '</div>';
  }
  function tr(key, cells) { return '<tr data-row-key="' + esc(key) + '">' + cells.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; }
  function box(id, label, value, more) {
    return '<input class="in' + (more.look ? ' ' + more.look : '') + '" id="' + ID + '-' + id + '" aria-label="' + esc(label) + '" value="' + esc(value) + '"' + (more.at || '') + '>';
  }
  function area(id, label, value, most, hint) {
    return '<textarea class="in" id="' + ID + '-' + id + '" aria-label="' + esc(label) + '" maxlength="' + most + '" placeholder="' + esc(hint) + '">' + esc(value) + '</textarea>';
  }
  function pick(id, label, value, options) {
    return '<select class="in" id="' + ID + '-' + id + '" aria-label="' + esc(label) + '">' + options.map(function (o) {
      return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(value) ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
    }).join('') + '</select>';
  }
  function reason(kind) { return '<div class="err" id="' + ID + '-' + kind + '-reason" role="status" aria-live="polite" style="display:none"></div>'; }
  function feeOf(b, kind) { return b.fees && Number.isInteger(b.fees[kind]) ? b.fees[kind] : null; }

  /*
    Who a letter or a parcel is for (#4834): the server's letterTo, your
    friends by name, each sending its profile id. Two friends with the same
    name show their profile, the way the Office tab does.
  */
  function addressee(id, label, value, list) {
    return pick(id, label, value, [['', 'Who it is for']].concat(list.filter(function (o) { return o && Number(o.pid) > 0; }).map(function (o) {
      var name = String(o.name || 'Somebody');
      var twin = list.some(function (x) { return x !== o && String((x && x.name) || '') === name; });
      return [String(o.pid), name + (twin ? ', profile ' + o.pid : '')];
    })));
  }

  var SHEETS = {
    read: function (b) {
      var list = reading.charAt(0) === 'p' && (b.pricePapers || [])[Number(reading.slice(1))];
      if (reading === 't') { return (b.trouble || []).length ? '<article class="paper notice">' + troubleOf(b.trouble, true) + '</article>' + backRow('', 'Close') : ''; }
      if (list) { return '<article class="paper prices">' + priceOf(list) + '</article>' + backRow('', 'Close'); }
      var row = rowOf(b, reading.slice(1));
      if (!row) { return ''; }
      var acts = takingDown ? '' : (mayTake(b, row) ? doing('take', row.wanted ? 'Take the bounty' : row.haul ? 'Accept the haul' : row.letter ? 'Carry it' : 'Take the job', 'main go', row.n) : '') +
        (maySettle(b, row) ? doing('paid', 'Settled', 'main go', row.n) + doing('reopen', 'Put it back up', '', row.n) : '') +
        (plain(row) && row.job && !row.wanted && row.mine && row.taken ? doing('paid', 'Say it is done', 'main go', row.n) : '') +
        (row.held ? doing('drop', 'Hand it back', 'bad', row.n) : '');
      return '<article class="paper ' + kindOf(row) + '">' + paperOf(row, true) + '</article>' +
        '<div class="row"><span class="sp"></span>' + acts + (mayDown(b, row) ? doing('unpin', 'Take it down', 'bad', row.n) : '') + doing('back', 'Close') + '</div>';
    },
    note: function (b) {
      var d = drafts.note, job = d.kind === 'job';
      return heading('Pin a note') + '<div class="row">' + [['notice', 'Notice'], ['job', 'Job']].map(function (k) {
        return btn(k[1] + ', ' + coins(feeOf(b, k[0])), 'id="' + ID + '-k-' + k[0] + '" data-do="kind" data-kind="' + k[0] + '"', d.kind === k[0] ? 'on' : '');
      }).join('') + '</div>' + words(d, 'Title', 'What it says') +
        (job ? '<div class="row"><span class="dim">Reward</span>' + rewardBox(d, 'Job reward in gold') + '</div>' : '') +
        pinRow(coins(feeOf(b, job ? 'job' : 'notice')) + (job ? ', and the reward is held' : ''), 'Pin it');
    },
    wanted: function (b) {
      var d = drafts.wanted;
      return heading('Post a bounty') + words(d, 'Who, or what they look like', 'For what') +
        '<div class="row"><span class="dim">Reward written on it</span>' + rewardBox(d, 'Written reward in gold') +
        pick('alive', 'Alive, or alive or dead', d.alive, [['yes', 'Alive'], ['', 'Alive or dead']]) + '</div>' + pinRow(coins(feeOf(b, 'job')), 'Nail it up');
    },
    biz: function (b) {
      var d = drafts.biz, list = b.submit || [];
      if (!list.length) { return ''; }
      if (!list.some(function (x) { return x.id === d.id; })) { d.id = list[0].id; }
      return heading('Post a job for ' + (list.length === 1 ? list[0].name : 'a business')) + (list.length > 1 ? '<div class="row">' + pick('bizid', 'Which business', d.id, names(list)) + '</div>' : '') +
        words(d, 'Title', 'What it says') + '<div class="row"><span class="dim">Reward</span>' + rewardBox(d, 'Job reward in gold') + '</div>' +
        pinRow(coins(feeOf(b, 'job')) + ', and the reward is held', 'Pin it');
    },
    law: function () {
      var d = drafts.law;
      return heading('Post a proclamation') + words(d, 'Title', 'What the court says') +
        '<div class="row"><span class="dim">Lasts</span>' + pick('duration', 'How long it lasts', d.days, [['0', 'Until taken down'], ['7', '7 days'], ['30', '30 days']]) + '</div>' +
        pinRow('', 'Seal and post');
    },
    jobs: function (b) {
      var took = jobsTab === 'took';
      return heading('My jobs') + '<div class="tabs">' + [['took', 'Taken'], ['posted', 'Posted']].map(function (t) {
        return '<button type="button" data-do="jobstab" data-tab="' + t[0] + '"' + (jobsTab === t[0] ? ' class="on"' : '') + '>' + t[1] + '</button>';
      }).join('') + '</div>' + (took ? table(['Job', 'From', 'Pays', ''], [].concat.apply([], (b.jobs || []).map(function (j) {
        var key = 'j' + j.hold + ':' + j.n, body = plain(j) && j.text;
        return [tr(key, [esc(plain(j) ? j.title : j.text), esc(j.name), plain(j) ? esc(j.reward) : '',
          '<span class="row">' + (body ? btn(jobOpen[key] ? 'Hide' : 'Read', 'data-do="open" data-key="' + esc(key) + '"', 'small') : '') +
          (j.hold === b.hold ? doing('drop', 'Hand it back', 'small bad', j.n) : '<span class="dim">At ' + esc(j.where || j.hold) + '</span>') + '</span>'])
        ].concat(body && jobOpen[key] ? ['<tr data-row-key="' + esc(key) + 't"><td colspan="4" class="words">' + esc(j.text) + '</td></tr>'] : []);
      })), 'None.') : table(['Job', 'Taken by', 'Reward', ''], (b.posted || []).map(function (j) {
        var row = rowOf(b, j.n);
        return tr('m' + j.n, [esc(j.title), j.taken ? esc(j.taken) : '<span class="faint">Nobody yet</span>', esc(j.reward),
          j.taken && !j.haul && !j.letter ? doing('paid', 'Say it is done', 'small main', j.n) : row && mayDown(b, row) ? doing('unpin', 'Take it down', 'small bad', j.n) : '']);
      }), 'None.')) + backRow('', 'Close');
    },
    letter: function (b) {
      var v = submissionDrafts.letter.values, to = b.letterTo || [];
      if (!to.length) { return heading('Write a letter') + NO_FRIENDS + backRow(); }
      return heading('Write a letter') + '<div class="row"><span class="dim">To</span>' + addressee('to', 'Letter recipient', v.to, to) + '<span class="sp"></span><span class="dim">' +
        coins(feeOf(b, 'letter')) + ', and 15 for the courier</span></div>' + area('letter', 'Letter text', v.letter, LETTER_CHARS, 'The letter') + reason('letter') +
        backRow(doing('letter', 'Send it', 'main go'));
    },
    parcel: function (b) {
      var v = submissionDrafts.parcel.values, to = b.letterTo || [], pack = b.pack || [];
      if (!to.length || !pack.length) { return heading('Send a parcel') + (to.length ? '<div class="dim">Your pack is empty.</div>' : NO_FRIENDS) + backRow(); }
      return heading('Send a parcel') + '<div class="row"><span class="dim">To</span>' + addressee('p-to', 'Parcel recipient', v['p-to'], to) + '<span class="sp"></span><span class="dim">' +
        coins(feeOf(b, 'parcel')) + ', and the courier\'s pay</span></div><div class="row">' +
        pick('p-item', 'What goes in the parcel', v['p-item'], pack.map(function (e) { return [e.mark, e.what + (Number(e.count) > 1 ? ' (' + e.count + ')' : '')]; })) +
        box('p-count', 'How many go in the parcel', v['p-count'], { look: 'num', at: ' inputmode="numeric" placeholder="1"' }) + '<span class="dim">Courier\'s pay</span>' +
        box('p-pay', 'Parcel courier pay in gold', v['p-pay'], { look: 'num', at: ' inputmode="numeric" placeholder="' + (Number(b.parcelPayMin) || 15) + '"' }) + '</div>' +
        area('p-letter', 'Parcel letter', v['p-letter'], LETTER_CHARS, 'A letter with it') + reason('parcel') + backRow(doing('parcel', 'Send it', 'main go'));
    },
    haul: function (b) {
      var v = submissionDrafts.haul.values, dests = b.dests || [], biz = b.submit || [];
      return heading('Ask for a haul') + '<div class="row"><span class="dim">From</span><span>' + esc(b.where || b.hold) + '</span><span class="dim">To</span>' +
        pick('dest', 'Where the haul goes', v.dest, dests.map(function (d) { return [d.hold, d.where]; })) +
        (biz.length ? '<span class="dim">For</span>' + pick('h-for', 'Who the haul is for', v['h-for'], names(biz).concat([['me', 'Yourself']])) : '') + '</div>' +
        '<div class="row">' + box('haul', 'Haul cargo', v.haul, { look: 'wide', at: ' maxlength="200" placeholder="Goods, and how many"' }) + '<span class="dim">Pays</span>' +
        box('pay', 'Haul pay in gold', v.pay, { look: 'num', at: ' inputmode="numeric" placeholder="gold"' }) + '</div>' + reason('haul') +
        '<div class="row"><span class="dim">Fee ' + esc(feeOf(b, 'haul')) + ', company cut ' + esc(Number(b.haulCut) || 0) + '%</span><span class="sp"></span>' + doing('back', 'Back') + doing('haul', 'Pin it', 'main go') + '</div>';
    },
    hauls: function (b) {
      return heading('Haul requests') + table(['Goods', 'To', 'For', 'Pays', ''], (b.wall || []).filter(function (r) { return r.haul && !r.taken; }).map(function (r) {
        return tr('h' + r.n, [esc(r.goods), esc(r.dest), esc(r.name), esc(r.pay), mayTake(b, r) ? doing('take', 'Accept', 'small main', r.n) : '']);
      }), 'None.') + backRow('', 'Close');
    },
    // The company sees every haul it is carrying. Whoever asked for one, or the Steward where it was going, says at that board that it came.
    road: function (b) {
      var here = {}, rows = (b.road || []).slice();
      (b.arrivals || []).forEach(function (a) {
        here[a.from + ':' + a.n] = true;
        if (!rows.some(function (r) { return r.from === a.from && r.n === a.n; })) { rows.push({ from: a.from, n: a.n, goods: a.text, where: a.where, dest: a.dest, driver: a.hauler, at: a.at }); }
      });
      return heading('On the road') + table(['Goods', 'From', 'To', 'Driver', 'Left', ''], rows.map(function (r) {
        return tr('r' + r.from + r.n, [esc(r.goods), esc(r.where), esc(r.dest), esc(r.driver), esc(day(r.at)),
          here[r.from + ':' + r.n] ? btn('Delivered', 'data-do="done" data-from="' + esc(r.from) + '" data-n="' + esc(r.n) + '"', 'small main') : '']);
      }), 'None.') + backRow('', 'Close');
    },
    bounties: function (b) {
      return heading('Taken bounties') + table(['Bounty', 'Taken by', 'Written reward', ''], (b.wall || []).filter(function (r) { return r.wanted && r.taken; }).map(function (r) {
        return tr('b' + r.n, [esc(r.title), r.held ? 'You' : esc(r.taken), esc(r.reward),
          maySettle(b, r) ? '<span class="row">' + doing('paid', 'Settled', 'small main', r.n) + doing('reopen', 'Put it back up', 'small bad', r.n) + '</span>' : '']);
      }), 'None.') + backRow('', 'Close');
    },
    prices: function (b) {
      var list = b.submit || [], book = list.filter(function (x) { return x.id === pricesOf; })[0] || list[0];
      if (!book) { return ''; }
      pricesOf = book.id;
      return heading('Price list') + (list.length > 1 ? '<div class="tabs">' + list.map(function (x) {
        return '<button type="button" data-do="pricesof" data-id="' + esc(x.id) + '"' + (x === book ? ' class="on"' : '') + '>' + esc(x.name) + '</button>';
      }).join('') + '</div>' : '') + table(['Item', 'Buys at', 'Sells at'], (book.prices || []).map(function (p, i) {
        return tr(book.id + ':' + p.name, [esc(p.name), box('buy-' + i, p.name + ', buys at', p.buy == null ? '' : p.buy, { look: 'num', at: ' inputmode="numeric" data-focus-key="buy:' + esc(book.id + p.name) + '"' }),
          box('sell-' + i, p.name + ', sells at', p.sell == null ? '' : p.sell, { look: 'num', at: ' inputmode="numeric" data-focus-key="sell:' + esc(book.id + p.name) + '"' })]);
      }), 'No prices in ' + esc(book.name) + ' yet.') + saidLine() + backRow((book.prices || []).length ? doing('pinprices', 'Pin it', 'main go') : '');
    },
    takings: function (b) {
      var names2 = { notice: 'Notices', job: 'Jobs', wanted: 'Bounties', letter: 'Letters', parcel: 'Parcels', haul: 'Hauls' };
      return heading('Board takings, last 7 days') + table(['What', 'Count', 'Fees', 'To the court'], (b.takings || []).map(function (t) {
        return tr('t' + t.kind, [names2[t.kind], esc(t.count), esc(t.fees), esc(t.court)]);
      }), 'None.') + backRow('', 'Close');
    },
    fees: function (b) {
      return heading('Board fees, ' + holdName(b)) + table(['Paper', 'Fee'], FEES.map(function (f) {
        return tr('f' + f[0], [f[1], box('fee-' + f[0], f[1] + ' board fee', feeOf(b, f[0]) == null ? '' : feeOf(b, f[0]), { look: 'num', at: ' inputmode="numeric"' }) + ' gold']);
      })) + saidLine() + backRow(doing('setfees', 'Set fees', 'main go'));
    },
    move: function (b) {
      return heading('Move the board') + '<div class="row"><span class="dim">To</span><span>Where you stand</span></div>' +
        '<div class="row" style="justify-content:center">' + btn('<span class="kc">Q</span> Turn Left', 'data-do="rotate" data-angle="-15"') +
        '<div class="dial"><i id="' + ID + '-needle" style="transform:rotate(' + rotation + 'deg)"></i></div>' + btn('Turn Right <span class="kc">E</span>', 'data-do="rotate" data-angle="15"') + '</div>' +
        '<div class="row" style="justify-content:center"><span class="dim">Facing</span><b id="' + ID + '-angle">' + rotation + '°</b><span class="dim">Shift turns by 1°</span></div>' +
        (b.staff ? area('move-reason', 'Reason for moving the board', '', 200, 'Reason, kept in the staff record') : '') + saidLine() + backRow(doing('moveboard', 'Put it here', 'main go'));
    }
  };
  var NO_FRIENDS = '<div class="dim">You have no friends to write to yet.</div>';

  function names(list) { return list.map(function (x) { return [x.id, x.name]; }); }
  function words(d, title, body) {
    return box('title', title, d.title, { look: 'full', at: ' maxlength="' + TITLE_CHARS + '" placeholder="' + esc(title) + '"' }) + area('text', body, d.body, BODY_CHARS, body);
  }
  function rewardBox(d, label) { return box('reward', label, d.reward, { look: 'num', at: ' inputmode="numeric" placeholder="gold"' }); }
  function saidLine() { return '<div class="err" id="' + ID + '-said" role="status"' + (said ? '' : ' hidden') + '>' + esc(said) + '</div>'; }
  function pinRow(cost, words2) {
    return saidLine() + '<div class="row"><span class="dim" id="' + ID + '-cost">' + esc(cost) + '</span><span class="sp"></span>' + doing('back', 'Back') + doing('send', words2, 'main go') + '</div>';
  }
  function rowOf(b, n) { return (b.wall || []).filter(function (r) { return String(r.n) === String(n); })[0] || null; }
  function holdName(b) { return (b.where || 'Notice board') + (!b.where || /Hold$|^Raven Rock$/i.test(b.where) ? '' : ' Hold'); }

  // In place, so what is being typed and its focus outlast the update (#4475).
  function put(host, html) {
    var b = data && data.board;
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(host, html, b && b.here ? b.hold : ''); } else { host.innerHTML = html; }
  }

  function draw() {
    if (!root) { return; }
    rememberSubmissions();
    resetTakedown();
    clearBoardFieldError();
    var b = data && data.board;
    if (!b || !b.here) {
      part('hold').textContent = 'Notice board';
      sheet = '';
      put(part('wall'), '<div class="none">Step up to the board.</div>');
      put(part('rail'), btn('Close', 'data-do="close" data-focus-key="close"', 'shut'));
      put(part('over'), '');
      wire();
      return;
    }
    if (part('hold').textContent !== holdName(b)) { part('hold').textContent = holdName(b); }
    if (isUp(b)) {
      drafts[pending.sheet].title = drafts[pending.sheet].body = drafts[pending.sheet].reward = '';
      if (sheet === pending.sheet) { sheet = ''; }
      pending = null;
      said = '';
    }
    if (takingDown && !(b.guard || b.steward || b.staff)) { takingDown = false; }
    root.classList.toggle('down', takingDown);
    put(part('wall'), wallHtml(b));
    put(part('rail'), railHtml(b));
    // A paper that has come down, or an office no longer held, leaves its sheet with nothing on it.
    var inside = sheet ? SHEETS[sheet](b) : '';
    if (!inside) { sheet = ''; }
    put(part('over'), inside ? K.sheet('class="sheet" data-row-key="' + sheet + (sheet === 'read' ? reading : '') + '"', inside) : '');
    K.ringed(part('over'));
    filterPapers();
    rememberSubmissions();
    showSubmissionStatus();
    wire();
  }

  /*
    The notes fill the wood: each as large as leaves them all in sight, up to
    half as large again, and never more columns than there are notes.
  */
  var LARGEST_NOTE = 1.5, NOTE_ACROSS = 195;
  function spread() {
    var wall = part('wall'), papers = wall && wall.querySelector('.papers');
    if (!papers || !wall.clientHeight) { return; }
    var notes = papers.querySelectorAll('.paper:not([hidden])').length || 1;
    for (var n = LARGEST_NOTE; n >= 1; n = Math.round((n - 0.1) * 10) / 10) {
      papers.style.setProperty('--note', n);
      papers.style.columns = Math.round(NOTE_ACROSS * n) + 'px ' + notes;
      if (wall.scrollHeight <= wall.clientHeight) { return; }
    }
  }

  function filterPapers() {
    var want = query.toLowerCase().trim();
    Array.prototype.forEach.call(root.querySelectorAll('[data-search-paper]'), function (el) {
      el.hidden = el.getAttribute('data-search-paper').toLowerCase().indexOf(want) < 0;
    });
    spread();
  }

  function each(sel, fn) { Array.prototype.forEach.call(root.querySelectorAll(sel), fn); }
  function wire() {
    each('[data-do]', function (el) { el.onclick = onDo; });
    each('[data-section]', function (el) { el.onclick = function () { show(this.getAttribute('data-section')); }; });
    each('[data-read]', function (el) { el.onclick = function () { reading = this.getAttribute('data-read'); show('read'); }; });
    var d = drafts[sheet];
    if (!d) { return; }
    [['title', 'title'], ['text', 'body'], ['reward', 'reward'], ['alive', 'alive'], ['bizid', 'id'], ['duration', 'days']].forEach(function (pair) {
      var el = part(pair[0]);
      if (el) { el.oninput = el.onchange = function () { d[pair[1]] = String(this.value || ''); }; }
    });
  }

  function show(name) {
    sheet = name; said = '';
    if (!submissions.length) { submissionSaid = ''; }
    draw();
    var first = root.querySelector('.over input,.over select') || root.querySelector('.over button');
    if (first && first.focus) { first.focus(); }
  }
  function back() { sheet = ''; pending = null; said = ''; draw(); }

  function say(line) {
    said = line;
    var el = part('said');
    if (el) { el.textContent = line; el.hidden = !line; }
  }

  /*
    The page says what is missing before anything is sent, so nobody waits
    on the server for an empty title. The server checks every one of these
    again and refuses before any gold is taken.
  */
  function send() {
    var b = data && data.board, d = drafts[sheet];
    if (!b || !b.here || !d) { return; }
    var wanted = d.kind === 'wanted';
    if (!d.title.trim()) { say(wanted ? 'Say who.' : 'Give it a title.'); return; }
    if (d.title.length > TITLE_CHARS) { say('A title is up to ' + TITLE_CHARS + ' characters.'); return; }
    if (!d.body.trim()) { say(wanted ? 'Say for what.' : 'Write what it says.'); return; }
    if (d.body.length > BODY_CHARS) { say('What it says is up to ' + BODY_CHARS + ' characters.'); return; }
    var reward = 0;
    if (isPaid(d.kind)) {
      if (!/^\d+$/.test(d.reward.trim()) || !(Number(d.reward) > 0)) { say('A reward is a whole number of gold, above nothing.'); return; }
      reward = Number(d.reward);
    }
    var fields = [d.kind, reward, d.title, d.body, b.hold];
    if (sheet === 'law') { fields.push(Number(d.days)); }
    if (sheet === 'wanted') { fields.push(d.alive === 'yes'); }
    if (sheet === 'biz') { fields.push(d.id); }
    pending = { sheet: sheet, hold: b.hold, title: d.title, body: d.body, kind: d.kind, reward: reward, top: topN(b) };
    say('Putting it up. If it cannot go up, the chat says why.');
    net('/board-post-v1 ' + JSON.stringify(fields));
  }

  function sendPrices(b) {
    var book = (b.submit || []).filter(function (x) { return x.id === pricesOf; })[0], bad = '';
    if (!book) { return; }
    var lines = [];
    book.prices.forEach(function (p, i) {
      var buy = field(ID + '-buy-' + i), sell = field(ID + '-sell-' + i);
      if (!/^\d*$/.test(buy) || !/^\d*$/.test(sell)) { bad = bad || p.name + ': a price is a whole number of gold, or blank.'; }
      else if (buy && sell && Number(buy) > Number(sell)) { bad = bad || p.name + ': it cannot be bought for more than it is sold for.'; }
      if (buy !== String(p.buy == null ? '' : p.buy) || sell !== String(p.sell == null ? '' : p.sell)) { lines.push([p.name, buy, sell]); }
    });
    if (bad) { say(bad); return; }
    net('/book pin ' + book.id + ' ' + JSON.stringify(lines));
    back();
  }

  function onDo() {
    var verb = this.getAttribute('data-do');
    var n = this.getAttribute('data-n');
    var b = data && data.board;
    if (verb === 'close') { close(); return; }
    if (verb === 'back') { back(); return; }
    if (!b || !b.here) { return; }
    if (verb === 'compose') { show('note'); return; }
    if (verb === 'downmode') { takingDown = !takingDown; draw(); return; }
    if (verb === 'kind') { drafts.note.kind = this.getAttribute('data-kind') === 'job' ? 'job' : 'notice'; draw(); return; }
    if (verb === 'jobstab') { jobsTab = this.getAttribute('data-tab') === 'posted' ? 'posted' : 'took'; draw(); return; }
    if (verb === 'pricesof') { pricesOf = this.getAttribute('data-id'); said = ''; draw(); return; }
    if (verb === 'open') { var key = this.getAttribute('data-key'); jobOpen[key] = !jobOpen[key]; draw(); return; }
    if (verb === 'send') { send(); return; }
    if (verb === 'pinprices') { sendPrices(b); return; }
    if (verb === 'setfees') {
      var fees = FEES.map(function (f) { return field(ID + '-fee-' + f[0]); });
      if (!fees.every(function (f) { return /^\d{1,7}$/.test(f) && Number(f) <= 1000000; })) { say('A fee is a whole number of gold, up to 1,000,000.'); return; }
      net('/board fees ' + b.hold + ' ' + fees.map(Number).join(','));
      back();
      return;
    }
    if (verb === 'rotate') { rotateBoard(Number(this.getAttribute('data-angle'))); return; }
    if (verb === 'moveboard' && (b.steward || b.staff)) {
      var why = field(ID + '-move-reason');
      if (b.staff && !why) { say('Give a reason.'); return; }
      net('/board move ' + b.hold + ' ' + rotation + ' ' + why);
      close();
      return;
    }
    if (verb === 'letter') {
      if (!shown || !root.contains(this)) return;
      clearBoardFieldError();
      var to = document.getElementById(ID + '-to').value;
      var letter = document.getElementById(ID + '-letter').value;
      if (!needBoardField('to', to.trim(), 'Pick which friend the letter is for.', 'letter-reason') ||
          !needBoardField('letter', letter.trim(), 'Write what the letter says.', 'letter-reason')) return;
      try { encodeURIComponent(letter); }
      catch (eLetter) { showBoardReason('letter-reason', 'That letter contains invalid text. Nothing was sent; keep your draft.'); return; }
      sendSubmission('letter', [to, letter]);
      return;
    }
    if (verb === 'haul') {
      if (!shown || !root.contains(this)) return;
      clearBoardFieldError();
      var pay = field(ID + '-pay').replace(/[^0-9]/g, '');
      var dest = field(ID + '-dest');
      var what = field(ID + '-haul');
      if (!needBoardField('dest', dest, 'Choose the haul destination.', 'haul-reason') ||
          !needBoardField('haul', what, 'Say what the haul carries.', 'haul-reason') ||
          !needBoardField('pay', pay, 'Enter the haul pay in gold.', 'haul-reason')) return;
      sendSubmission('haul', [pay, dest, what, field(ID + '-h-for').replace(/^me$/, '')]);
      return;
    }
    if (verb === 'parcel') {
      if (!shown || !root.contains(this)) return;
      clearBoardFieldError();
      var pto = document.getElementById(ID + '-p-to').value;
      var pwords = document.getElementById(ID + '-p-letter').value;
      var item = field(ID + '-p-item');
      var pcount = field(ID + '-p-count').replace(/[^0-9]/g, '') || '1';
      var ppay = field(ID + '-p-pay').replace(/[^0-9]/g, '');
      if (!needBoardField('p-to', pto.trim(), 'Pick which friend the parcel is for.', 'parcel-reason') ||
          !needBoardField('p-item', item, 'Pick what goes in the parcel.', 'parcel-reason') ||
          !needBoardField('p-pay', ppay, 'Enter the courier pay in gold.', 'parcel-reason') ||
          !needBoardField('p-letter', pwords.trim(), 'Write a letter to go with it.', 'parcel-reason')) return;
      try { encodeURIComponent(pwords); }
      catch (eParcel) { showBoardReason('parcel-reason', 'That parcel contains invalid text. Nothing was sent; keep your draft.'); return; }
      sendSubmission('parcel', [pto, pwords, ppay, item, pcount]);
      return;
    }
    if (!n) { return; }
    if (verb === 'unpin') { confirmTakedown(this, n); return; }
    if (verb === 'done') { net('/haul done ' + this.getAttribute('data-from') + ' ' + n); return; }
    if (verb === 'reopen') {
      var bounty = rowOf(b, n);
      if (bounty) { net('/board reopen ' + b.hold + ' ' + n + ' ' + bounty.at); }
    }
    if (verb === 'take') { net('/take ' + n); }
    if (verb === 'paid') { net('/job done ' + n); }
    if (verb === 'drop') { net('/dropjob ' + n); }
    // What was read is changing hands: back to the board, where the paper shows it.
    if (sheet === 'read') { back(); }
  }

  function open() {
    build();
    if (shown) { draw(); return; }
    shown = true;
    root.className = 'on';
    draw();
    if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'), part('hold'));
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
    if (el) { el.textContent = text; el.hidden = !String(text).trim(); }
  }

  function takedownTarget(n) {
    var b = data && data.board;
    if (!data || !Number.isSafeInteger(data.me) || data.me <= 0 || !b || !b.here || typeof b.hold !== 'string') return null;
    var wall = b.wall || [];
    for (var i = 0; i < wall.length; i++) {
      var row = wall[i];
      if (String(row.n) !== n) continue;
      if (!Number.isSafeInteger(row.n) || row.n <= 0 || !Number.isSafeInteger(row.at) || row.at < 0 ||
          !mayDown(b, row)) return null;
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
    sheet = ''; takingDown = false;
    if (root) { root.className = ''; }
    tell('closed');
  }

  function rotateBoard(delta) {
    rotation = ((rotation + delta) % 360 + 360) % 360;
    if (part('angle')) { part('angle').textContent = rotation + '°'; }
    if (part('needle')) { part('needle').style.transform = 'rotate(' + rotation + 'deg)'; }
  }
  document.addEventListener('keydown', function (ev) {
    if (!shown) { return; }
    if (sheet === 'move' && !/INPUT|TEXTAREA|SELECT/.test((ev.target && ev.target.tagName) || '') && /^[qe]$/i.test(ev.key)) {
      ev.preventDefault(); rotateBoard((ev.key.toLowerCase() === 'q' ? -1 : 1) * (ev.shiftKey ? 1 : 15)); return;
    }
    if (ev.key === 'Escape') {
      ev.preventDefault(); if (ev.repeat) return;
      if (takedownArm) { resetTakedown(); } else if (sheet) { back(); } else if (takingDown) { takingDown = false; draw(); } else { close(); }
    }
  });

  window.thornswoodBoard = {
    open: open,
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
      if (shown) { draw(); }
    }
  };

  tell('ready');
})();
