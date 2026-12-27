'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, World, War stage: where the war stands (#513). A stage is proposed and
  then confirmed, since it moves the world for everybody. Who did it is in the
  staff log (#2860). Everything here is the server's, under officePage.world,
  and it checks staff again on every line.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el, picked = '', draft = null;

  function editor(revision) {
    var d = draft;
    function field(key, words, most, tag) {
      var b = el(tag || 'input');
      b.value = d[key]; b.maxLength = most; b.disabled = key === 'id' && d.action === 'edit';
      b.setAttribute('aria-label', words); b.style.width = '100%';
      b.oninput = function () { d[key] = b.value; };
      return b;
    }
    return K.sheet(d.action === 'add' ? 'New stage' : 'Edit ' + d.name, '', [
      K.pairs([['Short name', field('id', 'Short name', 32)], ['Name', field('name', 'Name', 60)], ['What it says', field('text', 'What it says', 300, 'textarea')], ['Force', field('force', 'Force', 80)]]),
      K.line(K.press('Save', function () {
        if (!/^[a-z0-9-]{1,32}$/.test(d.id)) { K.settingsTold('The short name is small letters, numbers and dashes.', 'no'); return; }
        if (!d.name.trim() || !d.text.trim()) { K.settingsTold('Give it a name, and what it says.', 'no'); return; }
        K.officeSay('/world catalogue ' + d.action + ' ' + revision + ' ' + d.id + ' ' + encodeURIComponent(JSON.stringify({name: d.name, text: d.text, force: d.force})));
        picked = d.id; draft = null; K.draw(true);
      }, 'primary'), K.press('Cancel', function () { draft = null; K.draw(true); }))
    ]);
  }

  function view(o) {
    var w = o.world, now = w.stage || {}, revision = w.catalogueRevision, rows = w.stages || [], p = w.pending;
    var one = rows.filter(function (r) { return r.id === picked; })[0] || rows.filter(function (r) { return r.id === now.id; })[0];
    var may = Number.isSafeInteger(revision) && !w.catalogueError;
    if (draft && draft.revision !== revision) { draft = null; K.settingsTold('Somebody else changed the stages. Open the editor again.', 'no'); }
    function edit(action, row) { draft = {revision: revision, action: action, id: row.id || '', name: row.name || '', text: row.text || '', force: row.force || ''}; K.draw(true); }
    var add = K.button('Add a stage', function () { edit('add', {}); });
    add.disabled = !may || !!draft;
    function stage(r) {
      var is = r.id === now.id, change = K.press('Edit', function () { edit('edit', r); });
      var gone = K.press('Delete', function () { K.confirmChoice('Delete ' + r.name, 'It leaves the list of stages.', function () { K.officeSay('/world catalogue delete ' + revision + ' ' + r.id); }); }, 'bad');
      change.disabled = !may; gone.disabled = !may || !r.removable;
      return K.sheet(r.name, is ? 'now' : '', [
        K.pairs([['Text', r.text || 'none'], ['Force', r.force || 'none'], is && now.since ? ['Since', K.day(now.since)] : null, r.notice ? ['Its notice', 'put up in the name of ' + r.notice] : null]),
        K.line(is ? '' : K.press('Propose this stage', function () { K.officeSay('/world propose ' + r.id); }), change, gone)
      ]);
    }
    K.show(
      w.catalogueError ? el('div', 'said no', w.catalogueError) : null,
      K.line(el('span', 'dim', 'Now:'), K.box('chip stat on', now.name || now.id || 'none', 'span'), null, add),
      K.beside([K.table(['Stage', 'What it says', ''], rows.map(function (r) {
        return {on: one === r, pick: function () { K.whenLeave(function () { picked = r.id; draft = null; K.draw(true); }); }, cells: [r.name, r.text, r.id === now.id ? K.dot('gold', 'now') : null]};
      }))], [
        p ? K.sheet('Waiting: ' + (p.name || p.id), 'proposed' + (p.by ? ' by ' + p.by : '') + ', ' + K.day(p.at), [K.line(
          K.press('Confirm', function () {
            K.confirmChoice('Move the world to ' + (p.name || p.id), 'It counts for everybody at once' + (p.notice ? ', and its notice goes up.' : '.'), function () { K.officeSay('/world confirm ' + p.id + ' ' + p.at); });
          }), K.press('Drop', function () { K.officeSay('/world drop ' + p.at); }, 'bad'))]) : null,
        draft ? editor(revision) : one ? stage(one) : null
      ]));
  }

  K.page({
    name: 'war', tools: {world: view},
    dirty: function () { return !!draft; },
    discard: function () { draft = null; },
    closed: function () { draft = null; }
  });
})();
