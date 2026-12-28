'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  You, Character: the portrait and the facts beside it. The portrait is the
  character standing in the world, seen through a hole in the menu, so the
  front plugin is told where that hole is and turns the camera to it. While the
  game cannot show it, the picture kept from the last time stands in its place.

  The hole goes through everything the menu paints behind the picture: the veil
  over the world and the window. While the character is live both are painted by
  a layer of their own with the hole cut out of it, so nothing else on the page
  has one, and a list or a question that opens over the picture is whole.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var tell = K.tell, el = K.el, cap = K.cap;

  var wanted = 0, live = false, angle = Math.PI, zoom = 1, drag = null;
  var MOST_ZOOM = 4;       // the engine's own most (PortraitFrame.h): the face
  var told = '';           // where the front plugin was last told the hole is
  var held = null;         // says each second that the hole is still open
  var HOLD_MS = 1000;
  var kept = {};           // the last picture of each character, by number

  function profile() {
    var id = S.shown && S.tab === 'identity' && S.character && !S.character.creating && S.character.identity;
    var n = id ? Number(id.profile) : 0;
    return Number.isSafeInteger(n) && n > 0 ? n : 0;
  }
  function closePortrait() {
    if (profile() === wanted) return;
    if (wanted) tell('portrait close');
    wanted = 0; live = false; angle = Math.PI; zoom = 1; drag = null; told = '';
    if (held) { clearInterval(held); held = null; }
  }
  /* Opened once the page is laid out, since only then is it known where the hole is. */
  function openPortrait(picture) {
    var n = profile();
    if (!n) return;
    if (picture.getBoundingClientRect().width && innerWidth) wanted = n;
    placeHole();
    if (wanted && !held) held = setInterval(function () { told = ''; placeHole(); }, HOLD_MS);
  }
  /*
    Where the hole is now, to the front plugin and to the layers it is cut out
    of. The page scrolls and the window changes size, so it is asked again then.
    A place partly off the screen is not told: no camera can stand them there.

    THE CAMERA IS LENT to this page a few seconds at a time. The page asks for
    it again each second while the picture is up, and the front plugin takes it
    back once the asking stops, so a page that is gone for whatever reason
    cannot keep somebody looking at themselves.
  */
  function placeHole() {
    var picture = wanted && S.root && S.root.querySelector('.identity-picture');
    var at = picture && picture.getBoundingClientRect();
    if (!at || !at.width || !innerWidth) return;
    var where = [(at.left + at.width / 2) / innerWidth, (at.top + at.height / 2) / innerHeight, at.width / innerWidth, at.height / innerHeight].map(function (v) { return v.toFixed(4); }).join(' ');
    if (where !== told && at.left >= 0 && at.top >= 0 && at.right <= innerWidth && at.bottom <= innerHeight) {
      told = where;
      tell('portrait open ' + wanted + ' ' + where);
    }
    var panel = S.elBody.parentNode.getBoundingClientRect(), body = S.elBody.getBoundingClientRect();
    var hole = {left: at.left + 1, right: at.right - 1, top: Math.max(at.top + 1, body.top), bottom: Math.min(at.bottom - 1, body.bottom)};
    hole.round = Math.max(0, (parseFloat(getComputedStyle(picture).borderTopLeftRadius) || 0) - 1) * (picture.offsetWidth ? at.width / picture.offsetWidth : 1);
    S.root.style.setProperty('--hole-veil', around({left: 0, top: 0, right: innerWidth, bottom: innerHeight}, hole));
    /*
      The window's own layer is inside the box thornswood-scale.js enlarges, so
      its hole is said in the box's own pixels, before it is enlarged with it.
      Said in the screen's, it was enlarged twice: above 1080 lines the picture
      was open lower, further right and larger than its frame.
    */
    var box = S.elBody.parentNode, by = box.offsetWidth ? panel.width / box.offsetWidth : 1;
    function own(r) { return {left: (r.left - panel.left) / by, right: (r.right - panel.left) / by, top: (r.top - panel.top) / by, bottom: (r.bottom - panel.top) / by, round: (r.round || 0) / by}; }
    S.root.style.setProperty('--hole-win', around(own(panel), own(hole)));
  }
  /* A layer as big as box with the hole left out of it, as a clip-path. */
  function around(box, hole) {
    function n(v) { return v.toFixed(1); }
    var w = n(box.right - box.left), h = n(box.bottom - box.top), all = 'M0 0H' + w + 'V' + h + 'H0Z';
    if (hole.bottom <= hole.top) return 'path("' + all + '")';
    var l = hole.left - box.left, t = hole.top - box.top, r = hole.right - box.left, b = hole.bottom - box.top;
    var q = Math.min(hole.round, (r - l) / 2, (b - t) / 2);
    function corner(x, y) { return 'A' + n(q) + ' ' + n(q) + ' 0 0 1 ' + n(x) + ' ' + n(y); }
    return 'path(evenodd,"' + all + 'M' + n(l + q) + ' ' + n(t) + 'H' + n(r - q) + corner(r, t + q) + 'V' + n(b - q) + corner(r - q, b) +
      'H' + n(l + q) + corner(l, b - q) + 'V' + n(t + q) + corner(l + q, t) + 'Z")';
  }
  function turn(by) {
    if (!live || !Number.isFinite(by)) return;
    angle = ((angle + by + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    tell('portrait turn ' + wanted + ' ' + angle.toFixed(5));
  }
  /* One notch of the wheel is an eighth closer, or an eighth back. */
  function closer(notches) {
    if (!live || !Number.isFinite(notches)) return;
    var to = Math.min(MOST_ZOOM, Math.max(1, zoom * Math.pow(1.125, notches)));
    if (to === zoom) return;
    zoom = to;
    tell('portrait zoom ' + wanted + ' ' + zoom.toFixed(3));
  }
  function dress(picture) {
    picture.tabIndex = live ? 0 : -1;
    var still = !live && S.character.identity && kept[S.character.identity.profile];
    picture.style.backgroundImage = still ? 'url("' + still + '")' : '';
  }
  function pictureBox() {
    var picture = el('div', 'identity-picture');
    picture.setAttribute('aria-label', 'Character portrait');
    picture.onpointerdown = function (ev) {
      if (!live || ev.button !== 0) return;
      drag = {x: ev.clientX, id: ev.pointerId};
      if (picture.setPointerCapture) picture.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    };
    picture.onpointermove = function (ev) {
      if (!drag || drag.id !== ev.pointerId) return;
      var by = ev.clientX - drag.x;
      drag.x = ev.clientX; turn(by * 0.012);
    };
    picture.onpointerup = picture.onpointercancel = picture.onlostpointercapture = function () {
      if (!drag) return;
      drag = null;
      if (S.shown && S.tab === 'identity') K.draw(false);
    };
    // On the picture the wheel is the picture's: the page under it stays where it is.
    picture.onwheel = function (ev) {
      if (!live || !ev.deltaY) return;
      closer(ev.deltaY < 0 ? 1 : -1); ev.preventDefault();
    };
    picture.onkeydown = function (ev) {
      if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') { turn(ev.key === 'ArrowLeft' ? -0.18 : 0.18); ev.preventDefault(); }
      if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { closer(ev.key === 'ArrowUp' ? 1 : -1); ev.preventDefault(); }
    };
    dress(picture);
    return picture;
  }

  /* A box of facts, and no box at all where there is nothing to say. */
  function tile(label, value) { return Array.isArray(value) && !value.length || !value || value === 'None' ? null : K.tile(label, value); }
  function belongs(id, kind) {
    return (id.memberships || []).filter(function (m) { return (m.kind === 'faction') === (kind === 'faction'); })
      .map(function (m) { return el('div', '', m.name + ' \u00b7 ' + m.rank); });
  }
  function party() {
    var api = window.thornswoodParty, view = api && api.view ? api.view() : null;
    return (view && view.party || []).filter(function (m) { return !m.me; }).map(function (m) { return m.name; }).join(', ');
  }
  function role(name) {
    return K.dot(/patron|milk drinker|talos worshiper|thalmor boot-licker|sweetroll thief/i.test(name) ? 'gold' : /owner|leader|jarl|staff|dev|council/i.test(name) ? 'blue' : 'violet', name);
  }
  function view() {
    var c = S.character, id = c.identity || {}, roles = id.discord;
    var facts = [id.race];
    if (Number.isFinite(id.created) && id.created > 0) facts.push('made ' + K.day(id.created).replace(/^T/, 't').replace(/^Y/, 'y'));
    if (Number.isFinite(id.trackedMs)) facts.push(K.number(id.trackedMs / 3600000) + ' hours played');
    var hair = id.hair && id.hair.current, mine = calling();
    var name = el('div');
    name.appendChild(el('div', 'big', id.name || 'Character'));
    name.appendChild(el('div', 'dim', facts.filter(Boolean).join(' \u00b7 ')));
    var picture = pictureBox(), change = K.button('Change character', function () { K.whenLeave(function () { K.close(''); tell('switch'); }); });
    var page = K.beside([picture, change], [name,
        K.tiles([
          tile('Faction', belongs(id, 'faction')), tile('Business', belongs(id, 'business')), tile('Office', (id.offices || []).join(', ')),
          roles ? tile('Discord roles', roles.roles && roles.roles.length ? K.box('tags', roles.roles.map(role)) : '') : null,
          roles ? tile('Patron', roles.patron) : null,
          tile('Purse', Number.isFinite(id.gold) ? K.number(id.gold) + ' gold' : ''),
          tile('Hair', hair ? [K.swatch(hair.colour), hair.name] : ''),
          tile('Class', mine.cls), tile('Profession', mine.profession), tile('Party', party())
        ], 2)]);
    page.classList.add('character');
    K.show(page);
    openPortrait(picture);
  }

  // -- what every page about the character asks
  /* The classes, professions, skills and spells by name: one table, the one creation is drawn from. */
  function tables() { return window.thornswoodSkills.tables(); }
  function named(kind, key) { return tables()[kind].rows.filter(function (r) { return r.key === key; })[0] || null; }
  function halfName(key) {
    var name = '';
    tables().profession.rows.forEach(function (r) { (r.subs || []).forEach(function (h) { if (h.key === key) name = h.name; }); });
    return name || cap(key);
  }
  /* Values moved, as "+20 health, -5 speed", or with the name first as "Health +20, speed -5". */
  var VALUES = {
    health: 'health', healRateMult: 'health recovery%', attackDamageMult: 'melee damage', damageResist: 'armour',
    poisonResist: 'poison resistance', diseaseResist: 'disease resistance', magicka: 'magicka', magickaRateMult: 'magicka recovery%',
    spellPowerMult: 'spell power in your schools', magicResist: 'magic resistance', spellCostMult: 'spell cost in your schools',
    stamina: 'stamina', staminaRateMult: 'stamina recovery%', speedMult: 'speed', carryWeight: 'carry weight',
    critChance: 'critical chance', MarksmanPowerMod: 'bow damage%', DestructionPowerMod: 'Destruction damage%'
  };
  function valueWords(by, nameFirst) {
    return Object.keys(by || {}).filter(function (k) { return by[k]; }).map(function (k) {
      var n = by[k], word = VALUES[k] || k, share = /%$/.test(word);
      // Melee damage is a share of one: 0.05 is five per cent.
      if (k === 'attackDamageMult') { n = Math.round(n * 1000) / 10; share = true; }
      var much = (n > 0 ? '+' : '') + Math.round(n * 100) / 100 + (share ? '%' : '');
      word = word.replace('%', '');
      return nameFirst ? word + ' ' + much : much + ' ' + word;
    }).join(', ').replace(/^[a-z]/, function (c) { return c.toUpperCase(); });
  }
  function rankOf(key) { return cap((S.character.ranks || {})[key] || ''); }
  /* Class and profession in words, as "Gatherer \u00b7 Advanced". */
  function calling() {
    var c = S.character, cls = named('class', c['class']), prof = named('profession', c.profession);
    var halves = (c.half ? [c.half] : c.schools || []).map(function (h) { return [halfName(h), rankOf(h)].filter(Boolean).join(', '); });
    return {
      cls: cls ? [cls.name, rankOf(cls.key)].filter(Boolean).join(' \u00b7 ') : '',
      profession: prof ? [prof.name].concat(halves.length ? halves.join('; ') : []).join(' \u00b7 ') : ''
    };
  }
  /*
    A pick goes to the server, which answers every one with the character
    written again, a refusal among them. Until that is in, the buttons that
    would send another wait.
  */
  var sentFrom = null;
  function pick(words) {
    if (picking()) return;
    if (K.net('/pick ' + words)) sentFrom = S.character;
    K.draw(true);
  }
  function picking() { return !!sentFrom && sentFrom === S.character; }

  K.css([
    // A little under half the page is the character. The boxes beside them scroll by themselves, so the picture stays whole.
    // The row is never taller than the page has room for: what is under the fold of the page is cut out of the picture, and the camera stands them in all of it.
    '.cols.character{flex:1 1 640px;min-height:0;container-type:size;flex-wrap:nowrap;align-items:stretch}',
    '.cols.character>.col{flex:none;width:44%;min-width:0}',
    '.cols.character>.col+.col{flex:1;width:auto;overflow:hidden auto}',
    '.identity-picture{flex:1;min-height:0;box-sizing:border-box;width:100%;border:1px solid var(--line);border-radius:var(--round);background:radial-gradient(circle at 50% 40%,var(--accsoft),transparent 70%) center/auto 100% no-repeat,var(--bg2);touch-action:none;user-select:none}',
    '.portrait-live,.portrait-live>.panel,.portrait-live .identity-picture{background:none}',
    '.portrait-live::before,.portrait-live>.panel::after{content:"";position:absolute;z-index:-1;pointer-events:none}',
    '.portrait-live::before{inset:0;background:var(--menu-veil);clip-path:var(--hole-veil)}',
    '.portrait-live>.panel::after{inset:0;border-radius:calc(var(--round) + 4px);background:var(--menu-win);clip-path:var(--hole-win)}',
    '.portrait-live .identity-picture{cursor:grab}',
    '.portrait-live .identity-picture:active{cursor:grabbing}'
  ].map(function (r) { return r.indexOf('.portrait-live') === 0 ? r.replace(/\.portrait-live/g, '#' + K.ID + '.portrait-live') : '#' + K.ID + ' ' + r; }).join('\n') +
    // In a low menu the button stands beside the picture, which then has the whole height.
    '\n@container (max-height:320px){#' + K.ID + ' .cols.character>.col:first-child{flex-direction:row;align-items:stretch}#' + K.ID + ' .cols.character>.col:first-child>button{align-self:flex-end}}');
  if (typeof window.addEventListener === 'function') window.addEventListener('resize', placeHole);
  if (typeof document.addEventListener === 'function') document.addEventListener('scroll', placeHole, true);
  K.share({tables: tables, named: named, halfName: halfName, rankOf: rankOf, valueWords: valueWords, pick: pick, picking: picking});
  K.page({
    name: 'character', views: {'from:identity': view},
    drawnFrom: function (t) {
      if (t.key !== 'identity') return null;
      var c = S.character;
      return {data: [c.identity, c['class'], c.profession, c.half, c.schools, c.ranks, party()]};
    },
    beforeDraw: closePortrait,
    rootClass: function () { return wanted && live ? 'portrait-live' : ''; },
    holds: function () { return !!drag && S.tab === 'identity'; },
    closed: function (wasShown) { sentFrom = null; S.front = null; if (wasShown) closePortrait(); },
    /* What the server said no to, over the foot of the page the pick was made on. */
    character: function (now, before) {
      if (now && now.now) S.ahead = Date.now() - now.now;
      var note = now && now.note, old = before && before.note;
      if (!before || !S.shown || !note || !note.text || old && old.at === note.at && old.text === note.text) return;
      S.status = cap(note.text) + (/[.!?]$/.test(note.text) ? '' : '.'); S.statusKind = 'no';
    },
    api: {
      /*
        The person under the crosshair as the menu opened, from the front
        plugin: { id, name, halves }. With a tab, the menu opens on it.
      */
      inFront: function (who, tab) {
        var ok = who && /^[0-9a-f]+$/i.test(who.id || '');
        S.front = ok ? {id: String(who.id), name: String(who.name || 'Somebody'), halves: Array.isArray(who.halves) ? who.halves : []} : null;
        K.each('inFront', S.front, tab || '');
        if (tab) window.thornswoodMenu.openTab(tab);
        K.refresh(false);
      },
      setPortrait: function (who, on) {
        if (Number(who) !== wanted || !S.shown || S.tab !== 'identity' || live === !!on) return;
        live = !!on; drag = null;
        if (!S.root) return;
        S.root.classList.toggle('portrait-live', live);
        placeHole();
        var picture = S.root.querySelector('.identity-picture');
        if (picture) dress(picture);
      },
      /* The still kept of a character: a data URL the front plugin read from this machine. */
      setPortraitPicture: function (who, url) {
        if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(url || '')) return;
        kept[Number(who)] = url;
        var picture = S.root && S.root.querySelector('.identity-picture');
        if (picture && S.character) dress(picture);
      }
    }
  });
})();
