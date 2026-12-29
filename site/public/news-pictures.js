/* A note's lines and screenshots: the same escaped markup on the server and in browsers. */
(function () {
  'use strict';
  function valid(image) {
    return !!image && typeof image.url === 'string' && typeof image.alt === 'string' &&
      /^https:\/\/thornswood\.net\/news-[a-z0-9][a-z0-9-]{0,119}\.(?:png|jpg|webp)$/.test(image.url) &&
      image.alt.trim().length > 0 && image.alt.length <= 160 && !/[\x00-\x1f\x7f\]]/.test(image.alt);
  }
  /* A picture's line is a link to it. The "!" that makes a link a picture on
     GitHub is optional: a cloud session's way to GitHub takes it off (#10144). */
  function parse(line) {
    var m = /^!?\[([^\]\r\n]{1,160})\]\(([^\s]+)\)$/.exec(line);
    var image = m ? { url: m[2], alt: m[1].trim() } : null;
    return valid(image) ? image : null;
  }
  function esc(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function html(image) {
    if (!valid(image)) return '';
    var url = esc(image.url), caption = esc(image.alt);
    return '<figure class="news-picture">' +
      '<a href="' + url + '"><img src="' + url + '" alt="' + caption + '" loading="lazy" decoding="async" ' +
      'class="news-picture-image"></a><figcaption>' + caption + '</figcaption></figure>';
  }
  /* Every picture of one note, side by side where there is room. */
  function list(images) {
    var shown = (Array.isArray(images) ? images : []).map(html).join('');
    return shown ? '<div class="news-pictures">' + shown + '</div>' : '';
  }
  /* What changed, under a heading for each area when there is more than one
     (#10489). An entry whose details were written as one line comes as a
     string, so take a list or a line. */
  function lines(note) {
    var details = Array.isArray(note.details) ? note.details : (note.details ? [note.details] : []);
    var groups = Array.isArray(note.groups) && note.groups.length ? note.groups : [{ area: '', details: details }];
    return groups.map(function (g) {
      if (!g.details.length) return '';
      return (g.area ? '<h3>' + esc(String(g.area)) + '</h3>' : '') +
        '<ul>' + g.details.map(function (d) { return '<li>' + esc(String(d)) + '</li>'; }).join('') + '</ul>';
    }).join('');
  }
  var api = { parse: parse, valid: valid, html: html, list: list, lines: lines };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.ThornswoodNewsPictures = api;
}());
