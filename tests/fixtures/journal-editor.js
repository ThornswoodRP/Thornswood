'use strict';
/*
  The Journal page of the Esc menu, open on one page of one journal, written on
  the way somebody types in it: its words changed and its own handlers run.

    const p = journalEditor({ journalId, pageId, view, journals })
                             view() is the K view's social half, journals() what
                             the server keeps of the journals (view().journals
                             where it is left out)
    p.type(title, text)      writes the page's name and its words, a line to a line
    p.save()                 the writing stops for as long as the page waits, and
                             it saves itself; gives back the last line sent
    p.feed()                 the server's view arrives again
    p.title(), p.text()      what stands on the page
    p.foot()                 the words under it
    p.go(name)               the press on a journal or a page in the lists
  and everything esc-pages.js gives (box, answer, press, lines, ...).
*/
const escPages = require('./esc-pages');

module.exports = function journalEditor(options) {
  const p = escPages(), feedPanel = p.feed;
  let clock = Date.now();
  p.at(clock);
  p.sent = p.lines;
  function side() { return p.all('.side'); }
  p.paper = function () { return p.all('.jpaper')[0] || null; };
  p.titleBox = function () { return p.all('input').filter(function (i) { return i.getAttribute('aria-label') === 'Page name'; })[0] || null; };
  p.title = function () { return p.titleBox().value; };
  p.text = function () { return p.paper().childNodes.map(function (line) { return line.textContent; }).join('\n'); };
  p.foot = function () { return p.all('[data-jfoot]').map(function (f) { return f.textContent; }).join(''); };
  p.feed = function () {
    const view = options.view(), all = options.journals ? options.journals() : view;
    feedPanel(Object.assign(require('./esc-character')(clock), { journal: null }));
    p.win.thornswoodJournal.setData(view);
    p.win.thornswoodJournal.setJournals(all);
  };
  p.type = function (title, text) {
    const box = p.titleBox(), paper = p.paper();
    box.value = title; box.oninput();
    paper.textContent = '';
    text.split('\n').forEach(function (words) {
      const line = p.doc.createElement('p');
      line.appendChild(words ? p.doc.createTextNode(words) : p.doc.createElement('br'));
      paper.appendChild(line);
    });
    paper.oninput();
  };
  p.save = function () { clock += 2000; p.at(clock); return p.sent[p.sent.length - 1] || ''; };
  p.go = function (name) {
    const row = side().reduce(function (all, s) { return all.concat(s.querySelectorAll('button')); }, [])
      .filter(function (b) { return b.textContent.replace(/^\d+\. /, '').indexOf(name) === 0; })[0];
    if (!row) { return false; }
    row.click(); return true;
  };
  p.feed(); p.open('journal');
  p.sent.length = 0;
  return p;
};
