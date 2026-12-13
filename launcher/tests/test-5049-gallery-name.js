// test-5049-gallery-name.js
//
//     node launcher/tests/test-5049-gallery-name.js
//
// Issue #5049. The launcher sent a gallery picture's own file name to
// /api/gallery/submit, and the site keeps the name it is sent in the saved
// file's name and its public link. A phone or a capture tool names a file by
// when it was taken (IMG_20261130_154212.jpg), so the link said when the
// picture was made, which MediaStrip takes out of the file itself (#3648).
// The site needs only the kind of file (its allow list and signature check go
// by the extension), so the launcher sends "shot" and the extension, and no
// part of the name the person's file has.
//
// Read from Gallery.Submit's source: what goes in the query's name, and that
// nothing else in Submit puts the file's name in the request. Then the same
// rule run on the name main sent, to show it catches it.
//
// Reads two files, writes nothing, sends nothing.
'use strict';
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

const gallery = fs.readFileSync(path.join(REPO, 'launcher', 'app', 'Gallery.cs'), 'utf8').split(CR).join('');
const start = gallery.indexOf('public static string Submit(string path, string by, string note, string alt, out string copies)');
yes('Gallery.Submit is in Gallery.cs', start >= 0);
// Submit's body: up to the next method's summary.
const end = start >= 0 ? gallery.indexOf('/// <summary>', start) : -1;
const submit = start >= 0 ? gallery.slice(start, end > start ? end : undefined) : '';

// The query's name: the expression after "&name=" + Uri.EscapeDataString(.
const q = /"&name=" \+ Uri\.EscapeDataString\(([^)]*)\)/.exec(submit);
yes('Submit sends a name in the query', !!q);
const sentVar = q ? q[1].trim() : '';

// What that name is made of: the variable's one assignment in Submit.
function madeOf(v) {
  const m = new RegExp('string ' + v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' = ([^;]+);').exec(submit);
  return m ? m[1].trim() : null;
}
const made = /^[A-Za-z_][A-Za-z0-9_]*$/.test(sentVar) ? madeOf(sentVar) : sentVar;

// The rule: the name sent is the fixed word and the extension, nothing of the
// file's own name.
function onlyKind(expr) {
  return !!expr && /^"shot" \+ ext$/.test(expr);
}
yes('the name sent is "shot" and the extension, nothing of the file\'s own name (' + (made || sentVar || 'none') + ')', onlyKind(made));
yes('the extension comes from the path, lower case',
  /string ext = Path\.GetExtension\(path\)\.ToLowerInvariant\(\);/.test(submit));
yes('nothing in Submit takes the file\'s name (Path.GetFileName or GetFileNameWithoutExtension)',
  !/Path\.GetFileName(WithoutExtension)?\(path\)/.test(submit));
yes('and the extension still goes through the allowed kinds before anything is sent',
  submit.indexOf('ext') >= 0 && submit.indexOf('"&name="') > submit.indexOf('string ext'));

// The rule turns away what main sent: the picked file's whole name.
yes('the rule turns away the file\'s own name, as main sent it', !onlyKind('Path.GetFileName(path)') && !onlyKind('offered'));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
